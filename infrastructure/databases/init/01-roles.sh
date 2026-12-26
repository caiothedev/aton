#!/bin/sh
# Roda uma única vez, quando o volume do banco é criado.
set -eu

psql -v ON_ERROR_STOP=1 -v password="$POSTGRES_PROCESSOR_PASSWORD" \
    --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE aton_processor LOGIN PASSWORD :'password';
SQL
