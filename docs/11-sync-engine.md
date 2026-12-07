# PashuMitra — Offline-to-Online Sync Engine (`docs/11-sync-engine.md`)

> **Task:** Day 2, Task 6 — Offline-to-Online Sync Engine Foundation (Person A: App and Agent)  
> **Status:** Frontend sync runner + FastAPI batch sync + server-side idempotency implemented and unit-tested; live PostgreSQL/Docker integration pending Docker Desktop startup.

---

## 1. Sync Architecture

The sync engine connects the browser's IndexedDB `sync_queue` (`Dexie.js`) to the FastAPI backend (`POST /api/v1/sync/batch`):

- **Frontend (`frontend/src/offline/sync/syncService.ts`):**
  - Manual `runSync()` entrypoint (no automatic background sync or render-triggered sync).
  - Checks `isOnlineFn()` (`navigator.onLine` by default); skips network calls when offline (`outcome: 'offline'`).
  - Prevents overlapping runs via an in-memory lock (`outcome: 'already_running'`).
  - Reads `pending` items in creation order, slices up to `DEFAULT_SYNC_BATCH_SIZE` (`50`), marks them `syncing`, and POSTs with an `AbortController` timeout (`10_000ms`).
  - Reconciles per-item results: `accepted` / `duplicate` → `completed`; `retryable_error` (or network/timeout/malformed response) → `failed`; `permanent_error` → `dead_letter`.
- **Backend (`backend/app/api/sync.py`, `backend/app/services/sync_service.py`):**
  - Validates batch envelope (`MAX_SYNC_BATCH_SIZE = 50`; returns `422` if exceeded).
  - Validates and processes each item independently inside a SQLAlchemy `session.begin_nested()` savepoint so one invalid item never rolls back valid items in the same batch.
  - Enforces server-side idempotency via `sync_idempotency_keys` (`backend/app/models/sync_idempotency.py`, Alembic migration `20261207_0002`).

---

## 2. Provisional API Contract (`POST /api/v1/sync/batch`)

> **Status:** Provisional until `docs/06-shared-data-schemas.md` (`ADR-012`) is agreed by Persons A, B, and C.

### Request Example
```json
{
  "batch_id": "b1000000-0000-4000-8000-000000000001",
  "schema_version": 1,
  "items": [
    {
      "queue_item_id": "q1000000-0000-4000-8000-000000000001",
      "idempotency_key": "idem-0000-4000-8000-000000000001",
      "action_type": "animal.upsert",
      "entity_type": "animal",
      "entity_id": "a1000000-0000-4000-8000-000000000001",
      "payload": {
        "household_id": "h1000000-0000-4000-8000-000000000001",
        "species": "cattle",
        "name_or_label": "Gauri",
        "gov_tag_id": null
      },
      "created_at": "2026-12-07T09:00:00Z"
    }
  ]
}
```

### Response Example & Result Categories
```json
{
  "batch_id": "b1000000-0000-4000-8000-000000000001",
  "schema_version": 1,
  "results": [
    {
      "queue_item_id": "q1000000-0000-4000-8000-000000000001",
      "idempotency_key": "idem-0000-4000-8000-000000000001",
      "status": "accepted",
      "entity_id": "a1000000-0000-4000-8000-000000000001",
      "error_code": null,
      "message": "Processed successfully."
    }
  ]
}
```

- **`accepted`:** Processed for the first time; entity persisted and `idempotency_key` recorded.
- **`duplicate`:** `idempotency_key` already recorded; returns original stored result without repeating side effects.
- **`retryable_error`:** Temporary DB/transient error; savepoint rolled back, `idempotency_key` NOT recorded, client marks `failed` for future retry.
- **`permanent_error`:** Envelope/payload validation error, missing `animal_id` FK, or unsupported `action_type`; savepoint rolled back, client marks `dead_letter`.

---

## 3. Supported MVP Actions

- `animal.upsert` — creates/updates `animals` (`animal_id`, `household_id`, `species`, `name_or_label`, `gov_tag_id`).
- `case.upsert` — creates/updates `cases` (`case_id`, `animal_id`, `farmer_observations`, `status`, `family_approval_status`, optional `triage_metadata`).
- Any other `action_type` returns `permanent_error` (`UNSUPPORTED_ACTION`).

---

## 4. Test Coverage & Live Database Status (`2026-12-07`)

- **Frontend (`npm test`):** **3 test files, 26 tests passed** (`syncService.test.ts`: 8 tests covering creation order, offline skip, `accepted` & `duplicate` reconciliation, `retryable_error` → `failed`, `permanent_error` → `dead_letter`, timeout safety, malformed JSON safety, overlap prevention, and partial batch success).
- **Frontend Lint & Build:** `oxlint` **0 warnings, 0 errors** (23 files); `tsc -b && vite build` passed in 90ms.
- **Backend (`pytest -v`):** **15 passed** (0.17s) — including 8 sync tests in `tests/test_sync.py` against an isolated SQLite DB (`valid batch`, `duplicate key`, `concurrent duplicate`, `invalid item`, `unsupported action`, `mixed batch`, `oversized batch`, `rollback without false acceptance`).
- **Alembic & Docker Compose:** `alembic heads` → `20261207_0002 (head)`; `docker compose config -q` valid.
- **Docker / Live PostgreSQL:** Docker daemon was **not running** on the host, so live PostgreSQL migration (`alembic upgrade head`) and live Postgres sync integration tests were **not run**.

---

## 5. Known Limitations & Pending Decisions

- `sync_service.py` was tested against an isolated SQLite DB because Docker Desktop was not running; live PostgreSQL testing is still needed once Docker starts.
- Automatic background sync, retry scheduling, and Person B/C fields remain deferred until `ADR-012` is finalized.
