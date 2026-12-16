#!/usr/bin/env bash
# Runs the release on this computer.
#   scripts/release.sh up      build and start; reachable from this computer only
#   scripts/release.sh phone   also reachable from phones on the same network, over HTTPS
#   scripts/release.sh down    stop (the database is kept)
#   scripts/release.sh logs    follow the logs
#   scripts/release.sh demo-reset      put the made-up data back as new
#   scripts/release.sh vet-no-answer   SIMULATED: the asked vet does not reply
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=deploy/.env
compose() { docker compose -f deploy/compose.yml --env-file "$ENV_FILE" "$@"; }

ensure_env() {
  [ -f "$ENV_FILE" ] && return
  umask 077
  sed -e "s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" \
      -e 's/^APP_ENV=production$/APP_ENV=development/' \
      -e 's/^SEED_DEMO=false$/SEED_DEMO=true/' \
      -e 's/^COOP_ADMIN_PHONES=$/COOP_ADMIN_PHONES=+910000010001/' deploy/.env.example > "$ENV_FILE"
  echo "Wrote $ENV_FILE for a private demo: test sign-in and made-up data."
}

warn_test_sign_in() {
  if grep -q '^APP_ENV=development' "$ENV_FILE"; then
    echo "TEST SIGN-IN IS ON: demo accounts with a known password exist. Do not expose this to others."
  fi
}

case "${1:-}" in
  up)
    ensure_env
    compose up -d --build --wait
    echo "Running at https://localhost:$(sed -n 's/^HTTPS_PORT=//p' "$ENV_FILE")"
    warn_test_sign_in
    ;;
  phone)
    ensure_env
    ip="${2:-$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | cut -d' ' -f1)}"
    [ -n "$ip" ] || { echo "No network address found. Pass it: scripts/release.sh phone 192.168.1.5" >&2; exit 1; }
    export BIND_ADDRESS=0.0.0.0 SITE_HOST="$ip" SITE_ADDRESSES="https://localhost, https://$ip"
    compose up -d --build --wait
    https_port="$(sed -n 's/^HTTPS_PORT=//p' "$ENV_FILE")"
    http_port="$(sed -n 's/^HTTP_PORT=//p' "$ENV_FILE")"
    cat <<MSG

On a phone on the SAME network (a phone hotspot is safest):
  1. Open http://$ip:$http_port/pashumitra-ca.crt and install it as a CA certificate
     (Android: Settings > Security > Encryption and credentials > Install a certificate).
  2. Open https://$ip:$https_port
Remove the certificate from the phone when you have finished testing.
MSG
    warn_test_sign_in
    ;;
  demo-reset) ensure_env; compose exec -T api python -m app.services.seed_demo --reset ;;
  vet-no-answer) ensure_env; compose exec -T api python -m app.services.seed_demo --no-response ;;
  down) ensure_env; compose down ;;
  logs) ensure_env; compose logs -f --tail=100 ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
