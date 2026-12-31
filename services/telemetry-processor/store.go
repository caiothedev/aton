package main

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/caiothedev/aton/services/internal/telemetry"
)

const attemptTimeout = 10 * time.Second

const insertBattery = `
INSERT INTO battery_readings (
  organization_id, site_id, asset_id, occurred_at, event_id, ingested_at, sequence, correlation_id,
  soc_percent, soh_percent, voltage_v, current_a, temperature_c, power_kw
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
ON CONFLICT DO NOTHING`

const insertGrid = `
INSERT INTO grid_readings (
  organization_id, site_id, asset_id, occurred_at, event_id, ingested_at, sequence, correlation_id,
  power_kw, energy_imported_total_kwh, energy_exported_total_kwh, voltage_v, frequency_hz
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
ON CONFLICT DO NOTHING`

const insertLoad = `
INSERT INTO load_readings (
  organization_id, site_id, asset_id, occurred_at, event_id, ingested_at, sequence, correlation_id,
  power_kw, energy_total_kwh
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT DO NOTHING`

const insertSolar = `
INSERT INTO solar_readings (
  organization_id, site_id, asset_id, occurred_at, event_id, ingested_at, sequence, correlation_id,
  irradiance_w_m2, ambient_temperature_c, module_temperature_c, power_kw, energy_total_kwh
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
ON CONFLICT DO NOTHING`

// A late reading never replaces a newer one. The event ID breaks ties, so replays
// in any order end in the same state.
const upsertLatest = `
INSERT INTO latest_readings AS latest (
  organization_id, site_id, asset_id, kind, occurred_at, event_id, ingested_at, measurements
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
ON CONFLICT (organization_id, site_id, asset_id, kind) DO UPDATE SET
  occurred_at = excluded.occurred_at, event_id = excluded.event_id,
  ingested_at = excluded.ingested_at, measurements = excluded.measurements
WHERE (excluded.occurred_at, excluded.event_id) > (latest.occurred_at, latest.event_id)`

var kinds = map[string]string{
	telemetry.TypeBattery: "battery",
	telemetry.TypeGrid:    "grid",
	telemetry.TypeLoad:    "load",
	telemetry.TypeSolar:   "solar",
}

// latest returns the newest event of each asset and type. The fixed order keeps
// two processors from deadlocking on the same rows.
func latest(readings []reading) []telemetry.Event {
	newest := make(map[string]telemetry.Event)
	for _, r := range readings {
		id := r.event.Key() + "/" + r.event.EventType
		current, seen := newest[id]
		// The database keeps microseconds.
		order := r.event.OccurredAt.Truncate(time.Microsecond).Compare(current.OccurredAt.Truncate(time.Microsecond))
		if !seen || order > 0 || (order == 0 && r.event.EventID > current.EventID) {
			newest[id] = r.event
		}
	}
	events := make([]telemetry.Event, 0, len(newest))
	for _, id := range slices.Sorted(maps.Keys(newest)) {
		events = append(events, newest[id])
	}
	return events
}

type postgresStore struct{ pool *pgxpool.Pool }

const selectAssetTypes = `
SELECT organization_id || '/' || site_id || '/' || id, type FROM assets
WHERE (organization_id, site_id, id) IN (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))`

func (s *postgresStore) assetTypes(ctx context.Context, readings []reading) (map[string]string, error) {
	ctx, cancel := context.WithTimeout(ctx, attemptTimeout)
	defer cancel()
	assets := map[string]telemetry.Event{}
	for _, r := range readings {
		assets[r.event.Key()] = r.event
	}
	var organizations, sites, ids []string
	for _, e := range assets {
		organizations = append(organizations, e.OrganizationID)
		sites = append(sites, e.SiteID)
		ids = append(ids, e.AssetID)
	}
	rows, err := s.pool.Query(ctx, selectAssetTypes, organizations, sites, ids)
	if err != nil {
		return nil, err
	}
	types := make(map[string]string, len(assets))
	var key, assetType string
	_, err = pgx.ForEachRow(rows, []any{&key, &assetType}, func() error {
		types[key] = assetType
		return nil
	})
	return types, err
}

// insert writes all readings and the current state of their assets in one
// transaction, and returns how many readings were new.
func (s *postgresStore) insert(ctx context.Context, readings []reading) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, attemptTimeout)
	defer cancel()

	batch := &pgx.Batch{}
	for _, r := range readings {
		e := r.event
		args := []any{
			e.OrganizationID, e.SiteID, e.AssetID, e.OccurredAt, e.EventID, e.IngestedAt, e.Sequence, e.CorrelationID,
		}
		switch p := r.payload.(type) {
		case *telemetry.Battery:
			batch.Queue(insertBattery, append(args,
				p.SOCPercent, p.SOHPercent, p.VoltageV, p.CurrentA, p.TemperatureC, p.PowerKW)...)
		case *telemetry.Grid:
			batch.Queue(insertGrid, append(args,
				p.PowerKW, p.EnergyImportedTotalKWh, p.EnergyExportedTotalKWh, p.VoltageV, p.FrequencyHz)...)
		case *telemetry.Load:
			batch.Queue(insertLoad, append(args, p.PowerKW, p.EnergyTotalKWh)...)
		case *telemetry.Solar:
			batch.Queue(insertSolar, append(args,
				p.IrradianceWM2, p.AmbientTemperatureC, p.ModuleTemperatureC, p.PowerKW, p.EnergyTotalKWh)...)
		default:
			return 0, fmt.Errorf("event %s has unsupported payload %T", e.EventID, p)
		}
	}

	current := latest(readings)
	for _, e := range current {
		batch.Queue(upsertLatest, e.OrganizationID, e.SiteID, e.AssetID, kinds[e.EventType],
			e.OccurredAt, e.EventID, e.IngestedAt, e.Payload)
	}

	inserted := 0
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		results := tx.SendBatch(ctx, batch)
		for range readings {
			tag, err := results.Exec()
			if err != nil {
				_ = results.Close()
				return err
			}
			inserted += int(tag.RowsAffected())
		}
		// Close also reports a failure in the statements not read above.
		return results.Close()
	})
	if err != nil {
		return 0, err
	}
	return inserted, nil
}

// isDataError reports whether the database refused the values themselves. Such
// an error repeats on every attempt; all others are worth retrying.
func isDataError(err error) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && (strings.HasPrefix(pgErr.Code, "22") || strings.HasPrefix(pgErr.Code, "23"))
}
