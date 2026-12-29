#!/bin/sh
# Cria os papéis dos serviços e atualiza as senhas deles. Roda a cada subida, antes
# das migrações, para valer também em bancos que já existem.
set -eu

psql -v ON_ERROR_STOP=1 --no-psqlrc --quiet \
    -v processor_password="$POSTGRES_PROCESSOR_PASSWORD" \
    -v api_password="$POSTGRES_API_PASSWORD" \
    -v emqx_password="$POSTGRES_EMQX_PASSWORD" \
    -v monitor_password="$POSTGRES_MONITOR_PASSWORD" \
    -v relay_password="$POSTGRES_RELAY_PASSWORD" \
    -v auth_password="$POSTGRES_AUTH_PASSWORD" \
    -v planner_password="$POSTGRES_PLANNER_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', name)
FROM unnest(ARRAY['aton_processor', 'aton_api', 'aton_emqx', 'aton_monitor', 'aton_relay', 'aton_auth', 'aton_planner']) AS name
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name)
\gexec
ALTER ROLE aton_processor PASSWORD :'processor_password';
ALTER ROLE aton_api PASSWORD :'api_password';
ALTER ROLE aton_emqx PASSWORD :'emqx_password';
ALTER ROLE aton_monitor PASSWORD :'monitor_password';
ALTER ROLE aton_relay PASSWORD :'relay_password';
ALTER ROLE aton_auth PASSWORD :'auth_password';
ALTER ROLE aton_planner PASSWORD :'planner_password';
SQL
