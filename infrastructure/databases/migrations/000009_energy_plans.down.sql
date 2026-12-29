-- Os planos e as decisões sobre eles são perdidos; o que foi para a auditoria fica.
REVOKE ALL ON sites, assets, tariffs, latest_readings, solar_hourly, load_hourly FROM aton_planner;
DROP POLICY planner_read ON latest_readings;
DROP POLICY planner_read ON tariffs;
DROP POLICY planner_read ON assets;
DROP POLICY planner_read ON sites;
DROP TABLE planning_checks, energy_plans;
