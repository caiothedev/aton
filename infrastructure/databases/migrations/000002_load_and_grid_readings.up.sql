-- Mesma estrutura e mesma chave de battery_readings e solar_readings.

CREATE TABLE load_readings (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    event_id uuid NOT NULL,
    ingested_at timestamptz NOT NULL,
    persisted_at timestamptz NOT NULL DEFAULT now(),
    sequence bigint,
    correlation_id text NOT NULL,
    power_kw double precision NOT NULL,
    energy_total_kwh double precision NOT NULL,
    PRIMARY KEY (organization_id, site_id, asset_id, occurred_at, event_id)
);

CREATE TABLE grid_readings (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    event_id uuid NOT NULL,
    ingested_at timestamptz NOT NULL,
    persisted_at timestamptz NOT NULL DEFAULT now(),
    sequence bigint,
    correlation_id text NOT NULL,
    power_kw double precision NOT NULL,
    energy_imported_total_kwh double precision NOT NULL,
    energy_exported_total_kwh double precision NOT NULL,
    voltage_v double precision NOT NULL,
    frequency_hz double precision NOT NULL,
    PRIMARY KEY (organization_id, site_id, asset_id, occurred_at, event_id)
);

COMMENT ON COLUMN grid_readings.power_kw IS 'Positivo importando, negativo exportando';

SELECT create_hypertable('load_readings', by_range('occurred_at', INTERVAL '1 day'), create_default_indexes => false);
SELECT create_hypertable('grid_readings', by_range('occurred_at', INTERVAL '1 day'), create_default_indexes => false);

GRANT SELECT, INSERT ON load_readings, grid_readings TO aton_processor;
