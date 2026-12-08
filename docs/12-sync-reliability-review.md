# PashuMitra — Sync Reliability Review (`docs/12-sync-reliability-review.md`)

> **Task:** Day 2, Task 7 — Sync Reliability Review (Person A: App and Agent)  
> **Status:** Code audit, defect fixes, and isolated regression suites complete; live PostgreSQL verification remains pending Docker Desktop startup.

---

## 1. End-to-End Lifecycle Traces & Contract Comparison

### `animal.upsert` Boundary Trace
1. **Local Repository (`frontend/src/offline/repositories.ts`):** `AnimalRecord` (`animal_id: string`, `household_id: string`, `species: string`, `name_or_label?: string`, `gov_tag_id?: string | null`, `created_at: string`, `updated_at: string`).
2. **Offline Queue (`frontend/src/offline/queue/queueService.ts`):** `SyncQueueItemRecord` (`queue_item_id: string`, `idempotency_key: string`, `action_type: 'animal.upsert'`, `entity_type: 'animal'`, `entity_id: string`, `payload: Record<string, unknown>`, `sync_status: 'pending'`, `retry_count: number`, `created_at: string`, `updated_at: string`, `last_attempt_at: string | null`).
3. **Sync Request (`frontend/src/offline/sync/syncService.ts` → `POST /api/v1/sync/batch`):** `SyncBatchRequest` (`batch_id: UUID`, `schema_version: int = 1`, `items: SyncBatchItemRequest[]`).
4. **Backend Service & Transaction (`backend/app/services/sync_service.py`):** `_upsert_animal` extracts `household_id` (`UUID`), `species` (`str`), `name_or_label` (`str | None`), `gov_tag_id` (`str | None`) and upserts `Animal` (`animal_id` PK = `entity_id`) + `SyncIdempotencyRecord` inside `session.begin_nested()`.
5. **Response & Local Reconciliation:** `accepted` / `duplicate` → `markCompleted(queue_item_id, expectedRetryCount)` (`sync_status: 'completed'`).

### `case.upsert` Boundary Trace
1. **Local Repository:** `CaseRecord` (`case_id: string`, `animal_id: string`, `status: string`, `farmer_observations: string`, `family_approval_status: string`, optional `triage_*` / `rag_*`).
2. **Offline Queue & Request:** Same `SyncQueueItemRecord` / `SyncBatchItemRequest` envelope with `action_type: 'case.upsert'`, `entity_type: 'case'`, `entity_id: case_id`.
3. **Backend Service:** `_upsert_case` validates `animal_id` (`UUID`, must exist in `animals` table or returns `permanent_error` `ANIMAL_NOT_FOUND`), `farmer_observations` (`str`), `status` (`str`), `family_approval_status` (`str`), and optional `triage_metadata` (`dict | None`).
4. **Contract Alignment Fix:** Added `'animal.upsert'` and `'case.upsert'` to `QueueActionType` in `frontend/src/offline/types.ts` to match the backend sync contract.

---

## 2. Check A — Idempotency Payload Conflict

- **Finding:** Previously, `SyncIdempotencyRecord` did not store a payload hash, so reusing an `idempotency_key` with a different payload returned `duplicate` (treated as `completed` by the client).
- **Fix:**
  - Added `request_hash` (`String(64)`) to `SyncIdempotencyRecord` (`backend/app/models/sync_idempotency.py`) and Alembic migration `20261207_0003_add_request_hash_to_idempotency.py`.
  - `_compute_request_hash()` hashes canonical JSON (`action_type`, `entity_type`, `entity_id`, `payload`).
  - `_duplicate_or_conflict_result()` returns `status: "permanent_error"` with `error_code: "IDEMPOTENCY_CONFLICT"` when `existing_idem.request_hash != request_hash`, and `"duplicate"` only when identical.
- **Regression Test:** `test_conflicting_payload_with_same_idempotency_key_rejected` (**PASS**).

---

## 3. Check B — Queue Crash Recovery

- **Finding:** Items left in `sync_status === 'syncing'` after a crash/reload were never picked up again by `runSync()`, and late responses from an earlier attempt could overwrite a newer attempt.
- **Fix:**
  - Added `recoverInterruptedSyncingItems()` and `getRetryableQueueItems()` (`pending` + `failed` in `created_at` order) in `frontend/src/offline/queue/queueService.ts`.
  - `runSync()` calls `recoverInterruptedSyncingItems()` on startup, moving stuck `syncing` items to `failed` (`retry_count + 1`).
  - Added `expectedRetryCount` guard (`STALE_ATTEMPT` error) to `markCompleted`, `markRetryableFailure`, and `markDeadLetter` so late responses from an earlier attempt cannot corrupt a newer attempt.
- **Regression Tests:** `queueService.test.ts` test #14 and `syncService.test.ts` test #11 (**PASS**).

---

## 4. Check C — Response Reconciliation

- **Finding:** Duplicate `queue_item_id` or `idempotency_key` entries in a server `results` array previously overwrote each other silently.
- **Fix:** `syncService.ts` now tracks `duplicateQueueIds` and `duplicateIdemKeys` and transitions ambiguous items to `failed` (`Duplicate per-item result in sync response.`) rather than `completed`.
- **Regression Tests:** `syncService.test.ts` tests #8, #10, and #12 verify missing item ID, unknown item ID, duplicate conflicting item IDs, omitted expected results, malformed JSON, and mixed batches never mark unconfirmed items `completed` (**PASS**).

---

## 5. Check E — Transaction & Migration Review

- **Atomicity:** Entity writes and `SyncIdempotencyRecord` inserts execute inside the same `session.begin_nested()` savepoint and commit together at `session.commit()`.
- **Rollback Safety:** `ItemValidationError` and `SQLAlchemyError` roll back the savepoint without inserting an `accepted` record (`test_database_rollback_does_not_record_false_acceptance` **PASS**).
- **Migrations (`20261207_0001`, `0002`, `0003`):** Match `Animal`, `Vet`, `Case`, and `SyncIdempotencyRecord` metadata (`alembic heads` → `20261207_0003 (head)`).
- **PostgreSQL Concurrency Caveat:** Concurrent duplicate tests ran against SQLite (file-level write locking). PostgreSQL row-level locking and `IntegrityError` handling under true concurrent PostgreSQL connections are **NOT VERIFIED** live until Docker Desktop is running.

---

## 6. Security Findings

- **Mass-Assignment Protection:** `_upsert_animal` and `_upsert_case` explicitly extract only whitelisted fields; arbitrary payload keys (`animal_id`, `created_at`) cannot overwrite protected attributes (`test_arbitrary_payload_fields_cannot_overwrite_protected_attributes` **PASS**).
- **Error Leakage:** `SQLAlchemyError` returns generic messages without stack traces or credentials.
- **Missing Authentication / Authorization:** Authentication and household-level authorization are **not yet implemented** on `/api/v1/sync/batch`. Any caller reaching the endpoint can currently upsert arbitrary `animal_id`/`case_id` UUIDs.

---

## 7. Exact Test Results & Live PostgreSQL Status (`2026-12-07`)

- **Backend (`cd backend && ../pashumitra/bin/pytest -v`):** **17 passed** (0.22s).
- **Alembic (`cd backend && ../pashumitra/bin/alembic heads`):** `20261207_0003 (head)`.
- **Frontend (`cd frontend && npm test && npm run lint && npm run build`):**
  - `vitest run`: **3 test files, 29 tests passed** (`offlineStorage`: 7, `queueService`: 12, `syncService`: 10).
  - `oxlint`: **0 warnings, 0 errors** (23 files).
  - `tsc -b && vite build`: **Passed** in 74ms.
- **Live PostgreSQL / Docker:** Docker daemon was **not running** (`docker info` failed). Live PostGIS migrations, `seed_vets`, and live Postgres sync integration tests remain **NOT VERIFIED / PENDING**.

---

## 8. Addendum (2026-12-08): Live PostgreSQL Result

The "NOT VERIFIED" caveats in Sections 5 and 7 are partly closed. On a live `postgis/postgis:16-3.4-alpine` database, a concurrent pair of identical sync requests returned exactly one `accepted` and one `duplicate` in 5 of 5 probes, and exactly one `Animal` and one idempotency row were stored (`backend/tests/test_postgres_live.py`, 3 passing runs). Limits: only two threads and a single entity were tried; heavier concurrency, other action types and failure injection are untested. The original sections above are unchanged.
