#!/bin/sh
# Cria os tópicos que ainda não existem. Valores para o ambiente local.
set -eu

WEEK_MS=604800000
MONTH_MS=2592000000

create() {
    rpk topic create "$1" --if-not-exists -X brokers="$BROKERS" \
        --partitions "$2" --replicas 1 --topic-config "retention.ms=$3"
}

create telemetry.validated 6 "$WEEK_MS"
create telemetry.rejected 1 "$WEEK_MS"
create alert.events 3 "$MONTH_MS"
create dead-letter.telemetry 1 "$MONTH_MS"
