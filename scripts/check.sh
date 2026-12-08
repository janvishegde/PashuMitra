#!/usr/bin/env bash
# Runs every automated check (backend lint/types/tests/migration head, frontend lint/tests/build).
# Live-PostgreSQL tests are skipped unless TEST_DATABASE_URL is set.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n==> %s\n' "$1"; }

step "Model files (needed for the frontend build; fetched once)"
[ -f frontend/src/assets/ort/ort-wasm-simd-threaded.wasm ] || bash scripts/fetch_model.sh
step "Backend: ruff"
(cd backend && ../pashumitra/bin/ruff check .)
step "Backend: mypy"
(cd backend && ../pashumitra/bin/mypy)
step "Backend: pytest"
(cd backend && ../pashumitra/bin/pytest -q)
step "Backend: alembic heads (must be a single head)"
heads="$(cd backend && ../pashumitra/bin/alembic heads | grep -c '(head)')"
if [ "$heads" != "1" ]; then echo "Expected exactly 1 alembic head, found $heads" >&2; exit 1; fi
step "Frontend: lint"
(cd frontend && npm run lint)
step "Frontend: tests"
(cd frontend && npm test)
step "Frontend: build"
(cd frontend && npm run build)

printf '\nAll checks passed.\n'
