#!/usr/bin/env bash
# Quick checks against a running release on this computer. Exits non-zero on the first failure.
set -euo pipefail
base="${1:-https://localhost:8443}"
http="${2:-http://localhost:8080}"

fail() { echo "FAIL: $1" >&2; exit 1; }
code() { curl -sk -o /dev/null -w '%{http_code}' "$@"; }

[ "$(code "$base/")" = 200 ] || fail "app page"
[ "$(code "$base/health")" = 200 ] || fail "API health"
[ "$(code "$base/health/db")" = 200 ] || fail "database health"
[ "$(code "$base/sw.js")" = 200 ] || fail "service worker"
[ "$(code "$http/")" = 307 ] || fail "HTTP is not redirected to HTTPS"
[ "$(code "$http/pashumitra-ca.crt")" = 200 ] || fail "certificate download"
[ "$(code "$base/docs")" = 200 ] && curl -sk "$base/docs" | grep -qi swagger && fail "API docs are exposed"
curl -skI "$base/" | grep -qi "content-security-policy" || fail "security headers"
curl -skI "$base/" | grep -qi "camera=(self)" || fail "camera and microphone are blocked for the app"
curl -skI "$base/health" | grep -qi "x-request-id" || fail "request id"
echo "Release checks passed."
