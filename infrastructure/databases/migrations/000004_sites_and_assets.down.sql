-- As organizações criadas para a telemetria antiga ficam; elas não têm membros.
DROP TRIGGER audit ON memberships;
DROP TRIGGER audit ON organizations;
DROP TABLE audit_events, tariffs, device_credentials, assets, sites;
DROP FUNCTION audit;
