# PashuMitra

> **IMPORTANT FOR ALL CONTRIBUTORS AND CODING AGENTS:**
> Before making any changes to this project, you **MUST** read [`log.txt`](./log.txt) in the project root to understand the current environment setup, history, and constraints.

## Python Environment

- **Python Version:** 3.11.15
- **Virtual Environment:** `./pashumitra/`

Activate the virtual environment before running any Python commands:

```bash
source ./pashumitra/bin/activate
```

## Frontend PWA Shell

The frontend PWA lives in `frontend/` (React + Vite + TypeScript + `vite-plugin-pwa`).

```bash
cd frontend
npm install
npm run dev      # Start local dev server
npm run build    # Type-check and build production PWA
npm run preview  # Preview production build with service worker
```

## Backend & PostgreSQL/PostGIS

The FastAPI backend lives in `backend/` and uses the `./pashumitra/` Python 3.11 virtual environment.

```bash
# Install backend dependencies
./pashumitra/bin/pip install -e "./backend[dev]"

# Start PostgreSQL + PostGIS (requires Docker Desktop)
cd backend
cp .env.example .env
docker compose up -d

# Run migrations and seed simulated vets
../pashumitra/bin/alembic upgrade head
../pashumitra/bin/python -m app.services.seed_vets

# Run API and tests
../pashumitra/bin/uvicorn app.main:app --reload
../pashumitra/bin/pytest
```
