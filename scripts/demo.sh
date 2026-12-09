#!/usr/bin/env bash
# One-command local demo: database, migrations, demo seed, backend and frontend (BL-12.3).
# Needs Docker with the pashumitra-postgis container already created, and the ./pashumitra venv.
set -euo pipefail
cd "$(dirname "$0")/.."
docker start pashumitra-postgis >/dev/null
(cd backend && ../pashumitra/bin/alembic upgrade head)
(cd backend && ../pashumitra/bin/python -m app.services.seed_demo)
echo "Starting backend on :8000 and frontend on :5173 (Ctrl+C stops both)."
trap 'kill 0' EXIT
(cd backend && ../pashumitra/bin/uvicorn app.main:app --port 8000) &
(cd frontend && npm run dev -- --port 5173) &
wait
