#!/usr/bin/env bash
# Simple secret scan (BL-12.5). Looks for likely keys in tracked files. It is a safety net, not a
# guarantee: it cannot find every secret and may flag harmless text. Review each hit.
set -euo pipefail
cd "$(dirname "$0")/.."
pattern='(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|(api[_-]?key|secret|password|token)["'"'"' ]*[:=]["'"'"' ]*[A-Za-z0-9/+_-]{20,})'
hits=$(git ls-files | grep -v -E '(package-lock\.json|\.png|\.ico|\.svg)$' | xargs grep -n -I -E -i "$pattern" 2>/dev/null | grep -v -E 'secret_scan\.sh|\.example|replace_with_' || true)
if [ -n "$hits" ]; then echo "Possible secrets:"; echo "$hits"; exit 1; fi
echo "No likely secrets found in tracked files."
