# PashuMitra — Backend & PostgreSQL/PostGIS Foundation (`docs/10-backend-database-foundation.md`)

> **Task:** Day 2, Task 5 — PostgreSQL + PostGIS and FastAPI Backend Foundation (Person A: App and Agent)  
> **Status:** Backend skeleton, models, Alembic migration, seed script, and unit tests verified; live PostgreSQL container startup/migration execution pending Docker Desktop startup.

---

## 1. Backend Folder Structure

```text
backend/
├── .env.example                 # Environment template (no real secrets)
├── alembic.ini                  # Alembic configuration
├── docker-compose.yml           # Local PostgreSQL + PostGIS container
├── pyproject.toml               # Python 3.11 dependencies & pytest config
├── app/
│   ├── main.py                  # FastAPI app factory (create_app)
│   ├── core/
│   │   └── config.py            # Pydantic BaseSettings configuration
│   ├── api/
│   │   └── health.py            # GET /health and GET /health/db
│   ├── models/
│   │   ├── animal.py            # Provisional Animal ORM model
│   │   ├── case.py              # Provisional Case ORM model (no diagnosis/Rx)
│   │   └── vet.py               # Provisional Vet ORM model (PostGIS Geography)
│   ├── schemas/
│   │   └── health.py            # Safe health response schemas
│   ├── services/
│   │   └── seed_vets.py         # Idempotent fictional simulated vet seeder
│   └── db/
│       ├── base.py              # SQLAlchemy 2.x DeclarativeBase + naming convention
│       ├── session.py           # Engine, sessionmaker, get_db, check_database_health
│       └── migrations/
│           ├── env.py           # Alembic env (ignores PostGIS spatial_ref_sys)
│           ├── script.py.mako
│           └── versions/
│               └── 20261207_0001_initial_postgis_and_provisional_tables.py
└── tests/
    ├── conftest.py              # Isolated test environment & TestClient
    └── test_foundation.py       # 7 unit/config/migration tests
```

---

## 2. Dependency Choices (Installed in `./pashumitra/`)

- **`fastapi` (`>=0.115,<1.0`) & `uvicorn[standard]` (`>=0.30,<1.0`):** Async REST API framework and ASGI server (`ADR-008`).
- **`sqlalchemy` (`>=2.0,<2.1`) & `psycopg[binary]` (`>=3.2,<4.0`):** SQLAlchemy 2.x ORM with modern PostgreSQL driver.
- **`geoalchemy2` (`>=0.15,<1.0`):** PostGIS `Geography(POINT, 4326)` column support in SQLAlchemy and Alembic.
- **`alembic` (`>=1.13,<2.0`):** Reversible schema migrations.
- **`pydantic-settings` (`>=2.4,<3.0`):** Typed environment configuration.
- **`pytest` (`>=8.3,<9.0`) & `httpx` (`>=0.27,<1.0`):** Automated backend testing (`ADR-013`).

---

## 3. Configuration & Docker Compose Usage

Copy `backend/.env.example` to `backend/.env` and set local development credentials before starting PostgreSQL:

```bash
cd backend
cp .env.example .env

# Start PostgreSQL + PostGIS (requires Docker Desktop running)
docker compose up -d

# Check container health
docker compose ps

# Stop container (preserves named volume pashumitra_pgdata)
docker compose down
```

- **Image:** `postgis/postgis:16-3.4-alpine`
- **Volume:** Named volume `pashumitra_pgdata`
- **Healthcheck:** `pg_isready`

---

## 4. Provisional Models & Alembic Migration

- **Models:**
  - `animals`: `animal_id` (UUID PK), `household_id` (UUID), `species`, `name_or_label`, `gov_tag_id`, `created_at`, `updated_at`. *(Person B ID fields omitted/adaptable until `ADR-012`.)*
  - `vets`: `vet_id` (UUID PK), `name`, `role`, `contact_phone` (simulated), `location` (`Geography(POINT, 4326)`), `is_available`, `is_simulated`.
  - `cases`: `case_id` (UUID PK), `animal_id` (FK), `status`, `farmer_observations`, `triage_metadata` (nullable JSON for Person C), `assigned_vet_id` (FK), `family_approval_status`, `created_at`, `updated_at`. *(No diagnosis or prescription fields.)*
- **Migration (`20261207_0001`):** Enables `CREATE EXTENSION IF NOT EXISTS postgis`, creates `animals`, `vets`, `cases` with PKs, FKs, and indexes, and provides a `downgrade()` dropping tables in reverse order.

```bash
# Run migrations (from backend/ with ./pashumitra/ activated and Postgres running)
../pashumitra/bin/alembic upgrade head
```

---

## 5. Seed Data & Initial API

```bash
# Run idempotent simulated vet seed (from backend/ with Postgres running)
../pashumitra/bin/python -m app.services.seed_vets
```

- Seeds 3 fictional vet/paravet records (`is_simulated=True`, names tagged `(SIMULATED)`, fictional `+91-00000-0000x` numbers, sample coordinates). Safe to re-run without duplicates.
- **API Endpoints:**
  - `GET /health` — returns `{"status": "ok", "service": ..., "environment": ...}`.
  - `GET /health/db` — runs `SELECT 1`; returns `200` when connected or `503` when unreachable without exposing credentials or stack traces.

---

## 6. Validation & Test Results (`2026-12-07`)

- `cd backend && ../pashumitra/bin/pytest -v`: **7 passed** (0.14s) — app `/health`, `/health/db` (mocked connected & unreachable), `Settings` isolation, model/schema imports, Alembic revision loading, and simulated seed validation.
- `cd backend && ../pashumitra/bin/alembic heads`: **`20261207_0001 (head)`**.
- `cd backend && docker compose config -q`: **Valid**.
- `cd frontend && npm test && npm run lint && npm run build`: **2 test files (18 tests) passed**, `oxlint` 0 warnings/0 errors, build passed in 85ms.
- **Unavailable Check:** Docker daemon was **not running** on the host during this task, so live PostgreSQL startup, `alembic upgrade head`, and `seed_vets` execution against a live DB could not be run yet.

---

## 7. Security & Pending Decisions

- `.env` is gitignored; `.env.example` uses placeholder values only.
- `/health/db` catches `SQLAlchemyError` and returns generic status without credentials or tracebacks.
- `docs/06-shared-data-schemas.md` (`ADR-012`) remains `DRAFT` pending Person B & C sign-off.
