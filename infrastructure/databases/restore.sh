#!/bin/sh
# Restaura um backup sem tocar no banco em uso.
#   restore.sh load <arquivo>  recria o banco aton_restored com o conteúdo do arquivo
#   restore.sh swap            põe aton_restored no lugar do atual, que fica guardado
#
# `swap` exige os serviços parados. As roles não estão no backup: database-roles as cria.
set -eu

RESTORED=aton_restored
export PGOPTIONS="-c client_min_messages=warning"
sql() { psql --no-psqlrc -v ON_ERROR_STOP=1 -qtA -d "$1" -c "$2"; }

case "${1:-}" in
load)
    file="/backups/$(basename "${2:?informe o arquivo}")"
    pg_restore --list "$file" >/dev/null
    sql postgres "DROP DATABASE IF EXISTS $RESTORED WITH (FORCE)"
    sql postgres "CREATE DATABASE $RESTORED"
    sql "$RESTORED" "CREATE EXTENSION IF NOT EXISTS timescaledb"
    sql "$RESTORED" "SELECT timescaledb_pre_restore()" >/dev/null
    pg_restore --exit-on-error -d "$RESTORED" "$file"
    sql "$RESTORED" "SELECT timescaledb_post_restore()" >/dev/null
    sql "$RESTORED" "ANALYZE"
    ;;
swap)
    old="aton_before_$(date -u +%Y%m%d%H%M%S)"
    # Os processos do TimescaleDB também contam como conexões e voltam sozinhos.
    for database in aton "$RESTORED"; do
        sql "$database" "SELECT _timescaledb_functions.stop_background_workers()" >/dev/null
    done
    sql postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('aton', '$RESTORED')" >/dev/null
    # As duas trocas em uma transação: não há momento sem um banco `aton`.
    sql postgres "BEGIN; ALTER DATABASE aton RENAME TO $old; ALTER DATABASE $RESTORED RENAME TO aton; COMMIT"
    for database in "$old" aton; do
        sql "$database" "SELECT _timescaledb_functions.start_background_workers()" >/dev/null
    done
    echo "$old"
    ;;
*)
    echo "uso: restore.sh load <arquivo> | swap" >&2
    exit 2
    ;;
esac
