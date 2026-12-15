#!/usr/bin/env bash
# Replaces the release database with a backup. Takes a safety backup first.
#   scripts/restore_db.sh backups/<file>.dump [--yes]
set -euo pipefail
cd "$(dirname "$0")/.."
compose() { docker compose -f deploy/compose.yml --env-file deploy/.env "$@"; }

file="${1:-}"
[ -f "$file" ] || { echo "Usage: scripts/restore_db.sh backups/<file>.dump [--yes]" >&2; exit 1; }
# Refuse a damaged file before anything is deleted.
compose exec -T db pg_restore --list < "$file" > /dev/null

if [ "${2:-}" != "--yes" ]; then
  printf 'This replaces the release database with %s. Type restore to go on: ' "$file"
  read -r answer
  [ "$answer" = "restore" ] || { echo "Nothing changed."; exit 1; }
fi

echo "Safety copy of the current database: $(bash scripts/backup_db.sh)"
compose stop web api
compose exec -T db dropdb -U pashumitra --force pashumitra
compose exec -T db createdb -U pashumitra -T template0 pashumitra
compose exec -T db pg_restore -U pashumitra -d pashumitra --no-owner --exit-on-error < "$file"
compose up -d --wait
echo "Restored $file."
