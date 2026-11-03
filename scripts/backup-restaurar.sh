#!/bin/sh
# Restaura um dump gerado por scripts/backup.sh no banco de produção.
# Rodar na VM, na pasta do projeto:
#   sh scripts/backup-restaurar.sh backups/pulso-pulso-AAAAMMDD-HHMMSS.dump
# Para api e worker durante a restauração e sobe de novo no fim.
set -eu

ARQUIVO="${1:?uso: sh scripts/backup-restaurar.sh <arquivo.dump>}"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env"
[ -f "$ARQUIVO" ] || { echo "arquivo não encontrado: $ARQUIVO" >&2; exit 1; }

printf 'Isto SUBSTITUI os dados atuais do banco por %s. Digite "restaurar" para continuar: ' "$ARQUIVO"
read -r resposta
[ "$resposta" = "restaurar" ] || { echo "cancelado"; exit 1; }

$COMPOSE stop api worker
# --clean --if-exists apaga os objetos antes de recriar; --single-transaction desfaz tudo se falhar.
$COMPOSE exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$ARQUIVO"
$COMPOSE up -d api worker
echo "restauração concluída a partir de $ARQUIVO"
