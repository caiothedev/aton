package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/services/internal/telemetry"
)

const (
	attemptTimeout = 10 * time.Second
	retryInterval  = time.Second
	// Only one instance evaluates at a time; the others skip their turn.
	scanLock = 7_201
)

var (
	opened = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_alerts_opened_total",
		Help: "Alerts opened by this instance.",
	})
	resolved = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_alerts_resolved_total",
		Help: "Alerts resolved by this instance.",
	})
	scanFailures = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_alerts_scan_failures_total",
		Help: "Evaluations that failed and were left for the next turn.",
	})
	lastScan = promauto.NewGauge(prometheus.GaugeOpts{
		Name: "aton_alerts_last_scan_timestamp_seconds",
		Help: "When the last successful evaluation ended.",
	})
	scanDuration = promauto.NewHistogram(prometheus.HistogramOpts{
		Name:    "aton_alerts_scan_seconds",
		Help:    "Duration of each successful evaluation.",
		Buckets: prometheus.ExponentialBuckets(0.001, 2, 14),
	})
)

// evaluate compares every asset with its limits. A rule with no row for an asset
// means "unknown", and its alert stays as it is: an old value says nothing about
// the present. An asset without credential is out of service and has no alerts.
const evaluate = `
WITH observed AS (
  SELECT a.organization_id, a.site_id, a.id AS asset_id, a.configuration AS limits, a.stale_after_seconds,
    l.occurred_at,
    l.occurred_at >= now() - make_interval(secs => a.stale_after_seconds) AS fresh,
    (l.measurements ->> 'soc_percent')::float8 AS soc,
    coalesce(l.measurements ->> 'temperature_c', l.measurements ->> 'module_temperature_c')::float8 AS temperature,
    c.revoked_at IS NOT NULL AS revoked,
    r.rejected_at, r.reason
  FROM assets a
  LEFT JOIN latest_readings l ON (l.organization_id, l.site_id, l.asset_id, l.kind) =
    (a.organization_id, a.site_id, a.id, CASE a.type
      WHEN 'BATTERY_SYSTEM' THEN 'battery'
      WHEN 'ENERGY_LOAD' THEN 'load'
      WHEN 'GRID_CONNECTION' THEN 'grid'
      WHEN 'SMART_METER' THEN 'grid'
      WHEN 'SOLAR_ARRAY' THEN 'solar'
      WHEN 'SOLAR_INVERTER' THEN 'solar'
    END)
  LEFT JOIN device_credentials c ON (c.organization_id, c.site_id, c.asset_id) = (a.organization_id, a.site_id, a.id)
  LEFT JOIN latest_rejections r ON (r.organization_id, r.site_id, r.asset_id) = (a.organization_id, a.site_id, a.id)
), conditions AS MATERIALIZED (
  SELECT organization_id, site_id, asset_id, rule, severity, active, jsonb_strip_nulls(details) AS details
  FROM observed CROSS JOIN LATERAL (VALUES
    ('communication_lost', 'warning',
      NOT revoked AND NOT fresh,
      jsonb_build_object('last_reading_at', utc_text(occurred_at), 'stale_after_seconds', stale_after_seconds)),
    ('invalid_readings', 'warning',
      NOT revoked AND rejected_at > now() - interval '10 minutes',
      jsonb_build_object('rejected_at', utc_text(rejected_at), 'reason', reason)),
    ('soc_out_of_range', 'warning',
      CASE WHEN revoked OR NOT limits ?| ARRAY['min_soc_percent', 'max_soc_percent'] THEN false
        WHEN fresh THEN coalesce(soc < (limits ->> 'min_soc_percent')::float8, false)
          OR coalesce(soc > (limits ->> 'max_soc_percent')::float8, false) END,
      jsonb_build_object('soc_percent', soc,
        'min_soc_percent', limits -> 'min_soc_percent', 'max_soc_percent', limits -> 'max_soc_percent')),
    ('temperature_out_of_range', 'critical',
      CASE WHEN revoked OR NOT limits ?| ARRAY['min_temperature_c', 'max_temperature_c'] THEN false
        WHEN fresh THEN coalesce(temperature < (limits ->> 'min_temperature_c')::float8, false)
          OR coalesce(temperature > (limits ->> 'max_temperature_c')::float8, false) END,
      jsonb_build_object('temperature_c', temperature,
        'min_temperature_c', limits -> 'min_temperature_c', 'max_temperature_c', limits -> 'max_temperature_c'))
  ) AS rules (rule, severity, active, details)
  WHERE active IS NOT NULL
), opened AS (
  INSERT INTO alerts (organization_id, site_id, asset_id, rule, severity, details)
  SELECT organization_id, site_id, asset_id, rule, severity, details FROM conditions WHERE active
  ON CONFLICT (organization_id, site_id, asset_id, rule) WHERE resolved_at IS NULL DO NOTHING
  RETURNING id
), changed AS (
  UPDATE alerts SET
    clear_since = CASE WHEN active THEN NULL ELSE coalesce(clear_since, now()) END,
    resolved_at = CASE WHEN NOT active AND clear_since <= now() - $1::interval THEN now() END
  FROM conditions
  WHERE (alerts.organization_id, alerts.site_id, alerts.asset_id, alerts.rule) =
      (conditions.organization_id, conditions.site_id, conditions.asset_id, conditions.rule)
    AND resolved_at IS NULL
    AND (active = (clear_since IS NOT NULL) OR clear_since <= now() - $1::interval)
  RETURNING resolved_at
)
SELECT (SELECT count(*) FROM opened), (SELECT count(resolved_at) FROM changed)`

const upsertRejection = `
INSERT INTO latest_rejections AS latest (organization_id, site_id, asset_id, rejected_at, reason)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (organization_id, site_id, asset_id) DO UPDATE
SET rejected_at = excluded.rejected_at, reason = excluded.reason
WHERE excluded.rejected_at > latest.rejected_at`

type monitor struct {
	pool         *pgxpool.Pool
	log          *slog.Logger
	resolveAfter time.Duration
}

// watchState evaluates at a fixed pace. Everything it needs is in the database,
// so a failed or missed turn is made up for by the next one.
func (m *monitor) watchState(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		if err := m.scan(ctx); err != nil && ctx.Err() == nil {
			scanFailures.Inc()
			m.log.Warn("evaluation failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (m *monitor) scan(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, attemptTimeout)
	defer cancel()
	start := time.Now()
	var locked bool
	var newAlerts, ended int
	err := pgx.BeginFunc(ctx, m.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock($1)", scanLock).Scan(&locked); err != nil || !locked {
			return err
		}
		return tx.QueryRow(ctx, evaluate, m.resolveAfter).Scan(&newAlerts, &ended)
	})
	if err != nil || !locked {
		return err
	}
	scanDuration.Observe(time.Since(start).Seconds())
	lastScan.SetToCurrentTime()
	opened.Add(float64(newAlerts))
	resolved.Add(float64(ended))
	if newAlerts+ended > 0 {
		m.log.Info("alerts changed", "opened", newAlerts, "resolved", ended)
	}
	return nil
}

// watchRejections records when each asset last had a message refused. Offsets
// are committed only after the database has the result.
func (m *monitor) watchRejections(ctx context.Context, stream *kgo.Client) {
	for {
		fetches := stream.PollRecords(ctx, 500)
		if ctx.Err() != nil {
			return
		}
		fetches.EachError(func(topic string, partition int32, err error) {
			m.log.Error("fetch failed", "topic", topic, "partition", partition, "error", err)
		})
		records := fetches.Records()
		if len(records) == 0 {
			continue
		}
		batch := &pgx.Batch{}
		for _, r := range m.latestRejections(records) {
			batch.Queue(upsertRejection, r.organization, r.site, r.asset, r.at, r.reason)
		}
		for batch.Len() > 0 {
			err := m.store(ctx, batch)
			if err == nil {
				break
			}
			if ctx.Err() == nil {
				m.log.Warn("rejections not recorded, retrying", "error", err)
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(retryInterval):
			}
		}
		if err := stream.CommitRecords(ctx, records...); err != nil && ctx.Err() == nil {
			m.log.Warn("offset commit failed", "error", err)
		}
	}
}

func (m *monitor) store(ctx context.Context, batch *pgx.Batch) error {
	ctx, cancel := context.WithTimeout(ctx, attemptTimeout)
	defer cancel()
	return m.pool.SendBatch(ctx, batch).Close()
}

type assetRejection struct {
	organization, site, asset string
	at                        time.Time
	reason                    string
}

// latestRejections keeps the last rejection of each asset. Messages outside the
// telemetry topics belong to no asset and are ignored.
func (m *monitor) latestRejections(records []*kgo.Record) map[string]assetRejection {
	latest := map[string]assetRejection{}
	for _, record := range records {
		var r telemetry.Rejection
		if err := json.Unmarshal(record.Value, &r); err != nil {
			m.log.Warn("unreadable rejection ignored",
				"partition", record.Partition, "offset", record.Offset, "error", err)
			continue
		}
		organization, site, asset, err := telemetry.ParseTopic(r.Topic)
		if err != nil {
			continue
		}
		if previous, seen := latest[r.Topic]; !seen || r.RejectedAt.After(previous.at) {
			latest[r.Topic] = assetRejection{organization, site, asset, r.RejectedAt, r.Reason}
		}
	}
	return latest
}
