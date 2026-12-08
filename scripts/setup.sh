#!/usr/bin/env bash
# One-time local setup. Uses ONLY the project virtualenv ./pashumitra/ (Python 3.11).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -x ./pashumitra/bin/python ]; then
  echo "Missing ./pashumitra virtualenv. Create it with: python3.11 -m venv pashumitra" >&2
  exit 1
fi

version="$(./pashumitra/bin/python -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
if [ "$version" != "3.11" ]; then
  echo "./pashumitra must be Python 3.11 (found $version)." >&2
  exit 1
fi

echo "==> Installing backend dependencies"
./pashumitra/bin/pip install -e "./backend[dev]"

if [ ! -f backend/.env ]; then
  cp backend/.env.example backend/.env
  echo "==> Created backend/.env from template (edit the password for your machine)"
fi

echo "==> Installing frontend dependencies"
(cd frontend && npm install)

cat <<'MSG'

Setup complete. Next:
  1. Start Docker Desktop, then:  cd backend && docker compose up -d
  2. ../pashumitra/bin/alembic upgrade head
  3. ../pashumitra/bin/python -m app.services.seed_vets
  4. Backend:  cd backend && ../pashumitra/bin/uvicorn app.main:app --reload
  5. Frontend: cd frontend && npm run dev     (proxies /api to localhost:8000)
Run all checks any time with: scripts/check.sh
MSG
