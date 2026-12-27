-- Eventos ainda não publicados são perdidos.
-- A correção de keep_an_owner fica: ela não depende do resto desta migração.
DROP POLICY monitor_read ON device_credentials;
DROP POLICY monitor_read ON latest_readings;
DROP POLICY monitor_read ON assets;
REVOKE ALL ON assets, latest_readings, device_credentials FROM aton_monitor;
REVOKE ALL (organization_id, site_id, asset_id, revoked_at) ON device_credentials FROM aton_monitor;
DROP TABLE alerts, latest_rejections, outbox;
DROP FUNCTION publish_alert_event;
DROP FUNCTION utc_text;
