#!/bin/sh
# Faz um dump do Postgres (formato custom, comprimido) e apaga os mais antigos que a retenção.
# Usa as variáveis padrão do libpq: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.
#   BACKUP_DIR            pasta de destino (padrão /backups)
#   BACKUP_RETENCAO_DIAS  quantos dias manter (padrão 7)
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENCAO="${BACKUP_RETENCAO_DIAS:-7}"
BANCO="${PGDATABASE:-pulso}"

mkdir -p "$BACKUP_DIR"
carimbo="$(date +%Y%m%d-%H%M%S)"
destino="$BACKUP_DIR/pulso-$BANCO-$carimbo.dump"
parcial="$destino.parcial"

echo "[backup] iniciando dump de $BANCO em $(date -Iseconds)"
pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="$parcial" "$BANCO"
# Confere se o arquivo é legível antes de considerá-lo válido.
pg_restore --list "$parcial" > /dev/null
mv "$parcial" "$destino"
echo "[backup] ok: $destino ($(du -h "$destino" | cut -f1))"

# Retenção: remove dumps com mais de N dias (e parciais abandonados).
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pulso-*.dump' -mtime +"$((RETENCAO - 1))" -print -delete \
  | sed 's/^/[backup] removido: /'
find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.parcial' -mmin +60 -delete
