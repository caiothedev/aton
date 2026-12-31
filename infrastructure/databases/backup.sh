#!/bin/sh
# Backup lógico do banco em /backups.
#   backup.sh once    um backup agora
#   backup.sh daily   um por dia, enquanto o container estiver no ar
set -eu
umask 077

KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"
DAY_MINUTES=1440

backup() {
    # O horário é o do início: a restauração reprocessa a telemetria a partir dele.
    name="aton-$(date -u +%Y%m%dT%H%M%SZ).dump"
    partial="/backups/.$name.partial"
    # Fora do backup: tentativas de acesso, sessões e links de e-mail, que dariam acesso
    # às contas. Depois de restaurar, todos entram de novo.
    if ! pg_dump --format=custom --file="$partial" \
        --exclude-table-data=auth.rate_limits \
        --exclude-table-data=auth.sessions \
        --exclude-table-data=auth.verifications 2>/tmp/errors; then
        cat /tmp/errors >&2
        rm -f "$partial"
        return 1
    fi
    # Um arquivo cortado não lista o próprio conteúdo.
    pg_restore --list "$partial" >/dev/null
    mv "$partial" "/backups/$name"
    echo "$name"
    # Só depois de um backup novo dar certo.
    find /backups -maxdepth 1 -name 'aton-*.dump' -mmin "+$((KEEP_DAYS * DAY_MINUTES))" -delete
}

recent() { find /backups -maxdepth 1 -name 'aton-*.dump' -mmin "-$DAY_MINUTES" | grep -q .; }

case "${1:-}" in
once) backup ;;
daily)
    trap 'exit 0' TERM INT
    while true; do
        # Um reinício não repete o de hoje; uma falha é tentada de novo em 5 minutos.
        recent || backup || echo "backup falhou; nova tentativa em 5 minutos" >&2
        sleep 300 &
        wait $!
    done
    ;;
*)
    echo "uso: backup.sh once|daily" >&2
    exit 2
    ;;
esac
