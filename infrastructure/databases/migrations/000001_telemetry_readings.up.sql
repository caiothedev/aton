-- Uma hypertable por tipo de leitura, com a unidade no nome da coluna.
-- A chave primária deduplica reenvios (mesmo event_id e occurred_at) e também
-- atende a consulta por equipamento e período. Ela inclui a organização para que
-- um tenant não consiga bloquear eventos de outro reutilizando um event_id.

CREATE TABLE battery_readings (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    event_id uuid NOT NULL,
    ingested_at timestamptz NOT NULL,
    persisted_at timestamptz NOT NULL DEFAULT now(),
    sequence bigint,
    correlation_id text NOT NULL,
    soc_percent double precision NOT NULL,
    soh_percent double precision NOT NULL,
    voltage_v double precision NOT NULL,
    current_a double precision NOT NULL,
    temperature_c double precision NOT NULL,
    power_kw double precision NOT NULL,
    PRIMARY KEY (organization_id, site_id, asset_id, occurred_at, event_id)
);

COMMENT ON COLUMN battery_readings.power_kw IS 'Positivo carregando, negativo descarregando';

CREATE TABLE solar_readings (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    event_id uuid NOT NULL,
    ingested_at timestamptz NOT NULL,
    persisted_at timestamptz NOT NULL DEFAULT now(),
    sequence bigint,
    correlation_id text NOT NULL,
    irradiance_w_m2 double precision NOT NULL,
    ambient_temperature_c double precision NOT NULL,
    module_temperature_c double precision NOT NULL,
    power_kw double precision NOT NULL,
    energy_total_kwh double precision NOT NULL,
    PRIMARY KEY (organization_id, site_id, asset_id, occurred_at, event_id)
);

SELECT create_hypertable('battery_readings', by_range('occurred_at', INTERVAL '1 day'), create_default_indexes => false);
SELECT create_hypertable('solar_readings', by_range('occurred_at', INTERVAL '1 day'), create_default_indexes => false);

GRANT SELECT, INSERT ON battery_readings, solar_readings TO aton_processor;
