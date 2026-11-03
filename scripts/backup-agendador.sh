#!/bin/sh
# Loop do container `backup` (docker-compose.prod.yml): roda scripts/backup.sh uma vez por dia
# no horário BACKUP_HORA (HH:MM, fuso TZ — padrão America/Sao_Paulo).
set -eu

HORA="${BACKUP_HORA:-03:30}"
h="${HORA%%:*}"
m="${HORA##*:}"

segundos_ate_proxima() {
  agora=$(date +%s)
  alvo=$(date -d "$(date +%Y-%m-%d) $h:$m:00" +%s 2>/dev/null \
    || date -D '%Y-%m-%d %H:%M:%S' -d "$(date +%Y-%m-%d) $h:$m:00" +%s)
  if [ "$alvo" -le "$agora" ]; then
    alvo=$((alvo + 86400))
  fi
  echo $((alvo - agora))
}

echo "[backup] agendador ativo: todo dia às $HORA ($TZ), retenção ${BACKUP_RETENCAO_DIAS:-7} dias"
while true; do
  espera=$(segundos_ate_proxima)
  echo "[backup] próximo backup em ${espera}s"
  sleep "$espera"
  sh /scripts/backup.sh || echo "[backup] FALHOU em $(date -Iseconds)" >&2
done
