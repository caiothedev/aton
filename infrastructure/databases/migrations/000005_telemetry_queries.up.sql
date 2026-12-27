-- Consultas de telemetria: estado atual, agregados horários, compressão e retenção.

-- Última leitura de cada equipamento, mantida pelo processador na transação que grava
-- as leituras. Continua aqui depois que a retenção apaga a leitura.
CREATE TABLE latest_readings (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('battery', 'solar', 'load', 'grid')),
    occurred_at timestamptz NOT NULL,
    event_id uuid NOT NULL,
    ingested_at timestamptz NOT NULL,
    measurements jsonb NOT NULL,
    PRIMARY KEY (organization_id, site_id, asset_id, kind)
);

INSERT INTO latest_readings
SELECT DISTINCT ON (organization_id, site_id, asset_id)
    organization_id, site_id, asset_id, 'battery', occurred_at, event_id, ingested_at,
    jsonb_build_object(
        'soc_percent', soc_percent,
        'soh_percent', soh_percent,
        'voltage_v', voltage_v,
        'current_a', current_a,
        'temperature_c', temperature_c,
        'power_kw', power_kw
    )
FROM battery_readings
ORDER BY organization_id, site_id, asset_id, occurred_at DESC, event_id DESC;

INSERT INTO latest_readings
SELECT DISTINCT ON (organization_id, site_id, asset_id)
    organization_id, site_id, asset_id, 'solar', occurred_at, event_id, ingested_at,
    jsonb_build_object(
        'irradiance_w_m2', irradiance_w_m2,
        'ambient_temperature_c', ambient_temperature_c,
        'module_temperature_c', module_temperature_c,
        'power_kw', power_kw,
        'energy_total_kwh', energy_total_kwh
    )
FROM solar_readings
ORDER BY organization_id, site_id, asset_id, occurred_at DESC, event_id DESC;

INSERT INTO latest_readings
SELECT DISTINCT ON (organization_id, site_id, asset_id)
    organization_id, site_id, asset_id, 'load', occurred_at, event_id, ingested_at,
    jsonb_build_object(
        'power_kw', power_kw,
        'energy_total_kwh', energy_total_kwh
    )
FROM load_readings
ORDER BY organization_id, site_id, asset_id, occurred_at DESC, event_id DESC;

INSERT INTO latest_readings
SELECT DISTINCT ON (organization_id, site_id, asset_id)
    organization_id, site_id, asset_id, 'grid', occurred_at, event_id, ingested_at,
    jsonb_build_object(
        'power_kw', power_kw,
        'energy_imported_total_kwh', energy_imported_total_kwh,
        'energy_exported_total_kwh', energy_exported_total_kwh,
        'voltage_v', voltage_v,
        'frequency_hz', frequency_hz
    )
FROM grid_readings
ORDER BY organization_id, site_id, asset_id, occurred_at DESC, event_id DESC;

ALTER TABLE latest_readings ENABLE ROW LEVEL SECURITY;
CREATE POLICY members_read ON latest_readings FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY processor_all ON latest_readings TO aton_processor USING (true);
GRANT SELECT ON latest_readings TO aton_api;
GRANT SELECT, INSERT, UPDATE ON latest_readings TO aton_processor;

-- Agregados horários. Consultas somam o que ainda não foi materializado. As energias
-- são contadores: guardam-se os extremos, e a diferença é calculada na consulta.

CREATE MATERIALIZED VIEW battery_hourly
WITH (timescaledb.continuous, timescaledb.materialized_only = false, timescaledb.create_group_indexes = false) AS
SELECT organization_id, site_id, asset_id,
    time_bucket(INTERVAL '1 hour', occurred_at) AS bucket,
    count(*) AS samples,
    avg(power_kw) AS power_avg_kw,
    min(power_kw) AS power_min_kw,
    max(power_kw) AS power_max_kw,
    avg(soc_percent) AS soc_avg_percent,
    min(soc_percent) AS soc_min_percent,
    max(soc_percent) AS soc_max_percent,
    avg(temperature_c) AS temperature_avg_c,
    min(temperature_c) AS temperature_min_c,
    max(temperature_c) AS temperature_max_c
FROM battery_readings
GROUP BY organization_id, site_id, asset_id, bucket
WITH NO DATA;

CREATE MATERIALIZED VIEW solar_hourly
WITH (timescaledb.continuous, timescaledb.materialized_only = false, timescaledb.create_group_indexes = false) AS
SELECT organization_id, site_id, asset_id,
    time_bucket(INTERVAL '1 hour', occurred_at) AS bucket,
    count(*) AS samples,
    avg(power_kw) AS power_avg_kw,
    min(power_kw) AS power_min_kw,
    max(power_kw) AS power_max_kw,
    avg(irradiance_w_m2) AS irradiance_avg_w_m2,
    max(irradiance_w_m2) AS irradiance_max_w_m2,
    first(energy_total_kwh, occurred_at) AS energy_total_first_kwh,
    last(energy_total_kwh, occurred_at) AS energy_total_last_kwh,
    min(energy_total_kwh) AS energy_total_min_kwh,
    max(energy_total_kwh) AS energy_total_max_kwh
FROM solar_readings
GROUP BY organization_id, site_id, asset_id, bucket
WITH NO DATA;

CREATE MATERIALIZED VIEW load_hourly
WITH (timescaledb.continuous, timescaledb.materialized_only = false, timescaledb.create_group_indexes = false) AS
SELECT organization_id, site_id, asset_id,
    time_bucket(INTERVAL '1 hour', occurred_at) AS bucket,
    count(*) AS samples,
    avg(power_kw) AS power_avg_kw,
    min(power_kw) AS power_min_kw,
    max(power_kw) AS power_max_kw,
    first(energy_total_kwh, occurred_at) AS energy_total_first_kwh,
    last(energy_total_kwh, occurred_at) AS energy_total_last_kwh,
    min(energy_total_kwh) AS energy_total_min_kwh,
    max(energy_total_kwh) AS energy_total_max_kwh
FROM load_readings
GROUP BY organization_id, site_id, asset_id, bucket
WITH NO DATA;

CREATE MATERIALIZED VIEW grid_hourly
WITH (timescaledb.continuous, timescaledb.materialized_only = false, timescaledb.create_group_indexes = false) AS
SELECT organization_id, site_id, asset_id,
    time_bucket(INTERVAL '1 hour', occurred_at) AS bucket,
    count(*) AS samples,
    avg(power_kw) AS power_avg_kw,
    min(power_kw) AS power_min_kw,
    max(power_kw) AS power_max_kw,
    avg(voltage_v) AS voltage_avg_v,
    min(voltage_v) AS voltage_min_v,
    max(voltage_v) AS voltage_max_v,
    avg(frequency_hz) AS frequency_avg_hz,
    min(frequency_hz) AS frequency_min_hz,
    max(frequency_hz) AS frequency_max_hz,
    first(energy_imported_total_kwh, occurred_at) AS energy_imported_total_first_kwh,
    last(energy_imported_total_kwh, occurred_at) AS energy_imported_total_last_kwh,
    min(energy_imported_total_kwh) AS energy_imported_total_min_kwh,
    max(energy_imported_total_kwh) AS energy_imported_total_max_kwh,
    first(energy_exported_total_kwh, occurred_at) AS energy_exported_total_first_kwh,
    last(energy_exported_total_kwh, occurred_at) AS energy_exported_total_last_kwh,
    min(energy_exported_total_kwh) AS energy_exported_total_min_kwh,
    max(energy_exported_total_kwh) AS energy_exported_total_max_kwh
FROM grid_readings
GROUP BY organization_id, site_id, asset_id, bucket
WITH NO DATA;

CREATE INDEX ON battery_hourly (organization_id, site_id, asset_id, bucket);
CREATE INDEX ON solar_hourly (organization_id, site_id, asset_id, bucket);
CREATE INDEX ON load_hourly (organization_id, site_id, asset_id, bucket);
CREATE INDEX ON grid_hourly (organization_id, site_id, asset_id, bucket);

-- A janela da atualização precisa ser menor que a retenção: atualizar um período cujas
-- leituras já foram apagadas apagaria também os agregados dele.
SELECT add_continuous_aggregate_policy('battery_hourly',
    start_offset => INTERVAL '360 days', end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '15 minutes');
SELECT add_continuous_aggregate_policy('solar_hourly',
    start_offset => INTERVAL '360 days', end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '15 minutes');
SELECT add_continuous_aggregate_policy('load_hourly',
    start_offset => INTERVAL '360 days', end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '15 minutes');
SELECT add_continuous_aggregate_policy('grid_hourly',
    start_offset => INTERVAL '360 days', end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '15 minutes');

ALTER TABLE battery_readings SET (
    timescaledb.enable_columnstore,
    timescaledb.segmentby = 'organization_id, site_id, asset_id',
    timescaledb.orderby = 'occurred_at, event_id'
);
ALTER TABLE solar_readings SET (
    timescaledb.enable_columnstore,
    timescaledb.segmentby = 'organization_id, site_id, asset_id',
    timescaledb.orderby = 'occurred_at, event_id'
);
ALTER TABLE load_readings SET (
    timescaledb.enable_columnstore,
    timescaledb.segmentby = 'organization_id, site_id, asset_id',
    timescaledb.orderby = 'occurred_at, event_id'
);
ALTER TABLE grid_readings SET (
    timescaledb.enable_columnstore,
    timescaledb.segmentby = 'organization_id, site_id, asset_id',
    timescaledb.orderby = 'occurred_at, event_id'
);
CALL add_columnstore_policy('battery_readings', after => INTERVAL '7 days');
CALL add_columnstore_policy('solar_readings', after => INTERVAL '7 days');
CALL add_columnstore_policy('load_readings', after => INTERVAL '7 days');
CALL add_columnstore_policy('grid_readings', after => INTERVAL '7 days');
SELECT add_retention_policy('battery_readings', drop_after => INTERVAL '365 days');
SELECT add_retention_policy('solar_readings', drop_after => INTERVAL '365 days');
SELECT add_retention_policy('load_readings', drop_after => INTERVAL '365 days');
SELECT add_retention_policy('grid_readings', drop_after => INTERVAL '365 days');

-- O TimescaleDB não aceita políticas de linha junto com compressão e agregados. A API
-- só alcança estas views, limitadas às organizações do usuário.

CREATE VIEW member_battery_readings WITH (security_barrier) AS
SELECT * FROM battery_readings
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_battery_hourly WITH (security_barrier) AS
SELECT * FROM battery_hourly
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_solar_readings WITH (security_barrier) AS
SELECT * FROM solar_readings
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_solar_hourly WITH (security_barrier) AS
SELECT * FROM solar_hourly
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_load_readings WITH (security_barrier) AS
SELECT * FROM load_readings
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_load_hourly WITH (security_barrier) AS
SELECT * FROM load_hourly
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_grid_readings WITH (security_barrier) AS
SELECT * FROM grid_readings
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

CREATE VIEW member_grid_hourly WITH (security_barrier) AS
SELECT * FROM grid_hourly
WHERE organization_id IN (
    SELECT organization_id FROM memberships WHERE user_id = current_user_id()
);

GRANT SELECT ON
    member_battery_readings, member_battery_hourly,
    member_solar_readings, member_solar_hourly,
    member_load_readings, member_load_hourly,
    member_grid_readings, member_grid_hourly
    TO aton_api;
