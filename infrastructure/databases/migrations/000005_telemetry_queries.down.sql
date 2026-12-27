-- Descomprime as leituras; as que a retenção já apagou não voltam.
DROP VIEW
    member_battery_readings, member_battery_hourly,
    member_solar_readings, member_solar_hourly,
    member_load_readings, member_load_hourly,
    member_grid_readings, member_grid_hourly;
DROP MATERIALIZED VIEW battery_hourly;
DROP MATERIALIZED VIEW solar_hourly;
DROP MATERIALIZED VIEW load_hourly;
DROP MATERIALIZED VIEW grid_hourly;
SELECT remove_retention_policy('battery_readings');
CALL remove_columnstore_policy('battery_readings');
SELECT decompress_chunk(chunk, true) FROM show_chunks('battery_readings') AS chunk;
ALTER TABLE battery_readings SET (timescaledb.enable_columnstore = false);
SELECT remove_retention_policy('solar_readings');
CALL remove_columnstore_policy('solar_readings');
SELECT decompress_chunk(chunk, true) FROM show_chunks('solar_readings') AS chunk;
ALTER TABLE solar_readings SET (timescaledb.enable_columnstore = false);
SELECT remove_retention_policy('load_readings');
CALL remove_columnstore_policy('load_readings');
SELECT decompress_chunk(chunk, true) FROM show_chunks('load_readings') AS chunk;
ALTER TABLE load_readings SET (timescaledb.enable_columnstore = false);
SELECT remove_retention_policy('grid_readings');
CALL remove_columnstore_policy('grid_readings');
SELECT decompress_chunk(chunk, true) FROM show_chunks('grid_readings') AS chunk;
ALTER TABLE grid_readings SET (timescaledb.enable_columnstore = false);
DROP TABLE latest_readings;
