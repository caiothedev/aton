package main

import (
	"context"
	"errors"
	"fmt"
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

type postgresStore struct{ pool *pgxpool.Pool }

// insert writes all readings in one transaction and returns how many were new.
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
