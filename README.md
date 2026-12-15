# PashuMitra

> **IMPORTANT FOR ALL CONTRIBUTORS AND CODING AGENTS:**
> Before making any changes to this project, you **MUST** read [`log.txt`](./log.txt) in the project root to understand the current environment setup, history, and constraints.

## Roadmap & Project Status

PashuMitra is developed in 12 unified product phases, not by team member. Read these together with `log.txt` before starting new work:

- [`docs/MASTER-PRODUCT-ROADMAP.md`](./docs/MASTER-PRODUCT-ROADMAP.md) — primary reference: all 12 phases, actual status, dependencies and risks.
- [`docs/CLAUDE-IMPLEMENTATION-BACKLOG.md`](./docs/CLAUDE-IMPLEMENTATION-BACKLOG.md) — unfinished work that can be done through code and automated tests.
- [`docs/MANUAL-VERIFICATION-REGISTER.md`](./docs/MANUAL-VERIFICATION-REGISTER.md) — work needing real devices, real data, expert review or human decisions.
- Sync design: [`docs/14-sync-wiring.md`](./docs/14-sync-wiring.md), [`docs/16-sync-conflicts-and-pull.md`](./docs/16-sync-conflicts-and-pull.md).
- Architecture and history: [`docs/03-system-architecture.md`](./docs/03-system-architecture.md), [`docs/decisions/architecture-decisions.md`](./docs/decisions/architecture-decisions.md), [`docs/06-shared-data-schemas.md`](./docs/06-shared-data-schemas.md) (draft), and the earlier draft [`docs/00-roadmap.md`](./docs/00-roadmap.md) (superseded).

## Owner Decisions and Git Workflow

Owner decisions of 2026-12-08 are recorded in [`docs/decisions/architecture-decisions.md`](./docs/decisions/architecture-decisions.md) (ADR-008 to ADR-021) and summarised in section 4a of the roadmap. They are **provisional implementation authorisation, not formal team approval**. Notably, last-write-wins sync conflicts were rejected; they were replaced on 2026-12-09 by version-based conflict detection (BL-2.11).

Git: use local feature branches, commit after completed tasks, keep `main` intact, and **do not push to GitHub, force-push or rewrite history without explicit approval**.

## Python Environment

- **Python Version:** 3.11.15
- **Virtual Environment:** `./pashumitra/`

Activate the virtual environment before running any Python commands:

```bash
source ./pashumitra/bin/activate
```

## Setup and Checks

```bash
scripts/setup.sh   # installs backend (./pashumitra venv) and frontend dependencies, creates backend/.env
scripts/check.sh   # ruff, mypy, pytest, alembic head check, frontend lint/tests/build
```

CI (`.github/workflows/ci.yml`) runs the same checks plus the live-PostGIS suite and a release job (builds the containers, backup and restore, browser tests over HTTPS). It has not run on GitHub yet. API conventions: [`docs/15-api-conventions.md`](./docs/15-api-conventions.md).

## Release (containers with HTTPS)

```bash
scripts/release.sh up       # https://localhost:8443, this computer only
scripts/release.sh phone    # also phones on the same network
scripts/release.sh down
```

Settings, sign-in limits, phone certificate, backup and restore: [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md). API reference: [`docs/API_DOCUMENTATION.md`](./docs/API_DOCUMENTATION.md). Design: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md). Known limits: [`docs/KNOWN-ISSUES.md`](./docs/KNOWN-ISSUES.md).

## Roles and access

Who may do what, for every route: [`docs/ROLES-AND-PERMISSIONS.md`](./docs/ROLES-AND-PERMISSIONS.md) (generated from `backend/app/core/permissions.py`; rewrite it with `pashumitra/bin/python scripts/export_permissions.py`).

## Demo data

A fictional village with 12 households and 23 animals. Sign in as `+910000010001` (test code shown on screen).

```bash
scripts/release.sh demo-reset
```

Accounts, scenarios and the development-setup commands: [`docs/DEMO-DATA-AND-SCENARIOS.md`](./docs/DEMO-DATA-AND-SCENARIOS.md).

## Frontend PWA Shell

The frontend PWA lives in `frontend/` (React + Vite + TypeScript + `vite-plugin-pwa`).

```bash
cd frontend
npm install
npm run dev      # Start local dev server
npm run build    # Type-check and build production PWA
npm run preview  # Preview production build with service worker
```

In development the Vite server proxies `/api` and `/health` to the backend at `http://localhost:8000` (see `frontend/.env.example` and [`docs/14-sync-wiring.md`](./docs/14-sync-wiring.md)). Start the backend separately (see below) to let the app sync.

## Backend & PostgreSQL/PostGIS

The FastAPI backend lives in `backend/` and uses the `./pashumitra/` Python 3.11 virtual environment.

```bash
# Install backend dependencies
./pashumitra/bin/pip install -e "./backend[dev]"

# Start PostgreSQL + PostGIS (requires Docker Desktop; the image is linux/amd64, so it runs under emulation on Apple Silicon)
cd backend
cp .env.example .env
docker compose up -d

# Run migrations and seed simulated vets
../pashumitra/bin/alembic upgrade head
../pashumitra/bin/python -m app.services.seed_vets

# Run API and tests
../pashumitra/bin/uvicorn app.main:app --reload
../pashumitra/bin/pytest

# Live PostgreSQL/PostGIS tests (needs a database whose name ends in _test; its schema is dropped)
TEST_DATABASE_URL=postgresql+psycopg://<user>:<password>@localhost:5432/pashumitra_test ../pashumitra/bin/pytest -m postgres -v
```
