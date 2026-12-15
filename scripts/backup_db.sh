#!/usr/bin/env bash
# Saves the release database to backups/. The file holds personal data: keep it private.
set -euo pipefail
cd "$(dirname "$0")/.."
compose() { docker compose -f deploy/compose.yml --env-file deploy/.env "$@"; }

umask 077
mkdir -p backups
out="backups/pashumitra-$(date +%Y%m%d-%H%M%S).dump"
compose exec -T db pg_dump -U pashumitra -d pashumitra --format=custom > "$out.part"
mv "$out.part" "$out"
echo "$out"
