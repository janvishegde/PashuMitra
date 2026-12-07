# PashuMitra — Persistent Offline Action Queue (`docs/09-offline-action-queue.md`)

> **Task:** Day 2, Task 4 — Persistent Offline Action Queue (Person A: App and Agent)  
> **Status:** Implemented, unit-tested (`fake-indexeddb`), linted, and built; network synchronization deferred to Task 5+.

---

## 1. Queue Architecture

The persistent offline action queue lives in `frontend/src/offline/queue/` and builds directly on the existing `PashuMitraDB` (`pashumitra_local`, version `1`) `sync_queue` IndexedDB store (`frontend/src/offline/db.ts`):

- `frontend/src/offline/queue/queueService.ts` — `createOfflineQueueService()`, `isValidQueueTransition()`, and default singleton exports.
- `frontend/src/offline/queue/index.ts` — Public barrel export (re-exported via `frontend/src/offline/index.ts`).
- `frontend/src/offline/queue/queueService.test.ts` — Vitest + `fake-indexeddb` unit tests.

No second database was created, and **no Dexie schema version upgrade was required** because `sync_queue` v1 already defines `&idempotency_key`, `sync_status`, and `created_at` indexes.

---

## 2. Queue Item Structure

Defined by `SyncQueueItemRecord` in `frontend/src/offline/types.ts`:
- `queue_item_id`: UUID v4 primary key.
- `idempotency_key`: Unique UUID v4 key (auto-generated or caller-supplied).
- `action_type`, `entity_type`, `entity_id`, `payload`: Action metadata and mutation body.
- `sync_status`: `'pending' | 'syncing' | 'completed' | 'failed' | 'dead_letter'`.
- `retry_count`: Integer starting at `0`.
- `last_error`: `string | null` (initialized to `null`).
- `created_at`, `updated_at`, `last_attempt_at`: ISO 8601 UTC timestamps.

*(Note: `SyncStatus` in `types.ts` was aligned to the five Task 4 lifecycle states: `pending`, `syncing`, `completed`, `failed`, `dead_letter`.)*

---

## 3. Lifecycle States & Transition Rules

```text
pending      ──▶ syncing | failed | dead_letter
syncing      ──▶ completed | failed | dead_letter
failed       ──▶ syncing | dead_letter
completed    ──▶ (terminal — no transitions allowed)
dead_letter  ──▶ (terminal — no transitions allowed)
```

Invalid transitions throw `LocalStorageError('INVALID_TRANSITION', ...)`, preventing completed or dead-letter items from being accidentally reset or re-enqueued.

---

## 4. Idempotency, Transaction Safety & Retry Handling

- **Unique Index:** `sync_queue` enforces `&idempotency_key` in IndexedDB.
- **Duplicate Prevention:** `enqueueAction` runs inside a `db.transaction('rw', db.sync_queue, ...)` block, checks for an existing `idempotency_key`, and also catches `ConstraintError` — throwing `LocalStorageError('DUPLICATE_IDEMPOTENCY_KEY', ...)` without overwriting existing items. Concurrent `enqueueAction` calls with the same key serialize inside Dexie `rw` transactions so only one succeeds.
- **Retry & Dead-Letter:**
  - `markRetryableFailure(id, errorMessage)` transitions to `failed`, increments `retry_count`, and records `last_error` and `last_attempt_at` while preserving `queue_item_id`, `idempotency_key`, `payload`, and `created_at`.
  - `markDeadLetter(id, errorMessage)` transitions permanent failures (e.g., `4xx` validation errors) to `dead_letter`.
  - No automatic network retries or HTTP requests are performed in Task 4.

---

## 5. Public Service API

- `enqueueAction(input)`
- `getQueueItem(queueItemId)`
- `listQueueItems()`
- `listQueueItemsByStatus(status)`
- `getPendingQueueItems()` *(sorted by `created_at` ascending)*
- `getQueueCounts()` *(returns `{ pending, syncing, completed, failed, dead_letter, total }`)*
- `markSyncing(queueItemId)`
- `markCompleted(queueItemId)`
- `markRetryableFailure(queueItemId, errorMessage)`
- `markDeadLetter(queueItemId, errorMessage)`

---

## 6. Test Coverage & Results

Executed in `frontend/` on `2026-12-07`:
- `npm test` (`vitest run` with `fake-indexeddb/auto`): **2 test files, 18 tests passed** (`offlineStorage.test.ts`: 7 tests; `queueService.test.ts`: 11 tests covering all 13 required scenarios including UUID generation, caller-supplied keys, duplicate key rejection, status filtering/counts, valid/invalid transitions, retry increments, `dead_letter`, completed-item immutability, DB close/reopen persistence, and concurrent enqueue safety).
- `npm run lint` (`oxlint`): **0 warnings, 0 errors** (20 files).
- `npm run build` (`tsc -b && vite build`): **Passed** in `72ms`.

---

## 7. Future Sync Engine Integration & Known Limitations

- **Sync Engine Integration:** Future sync code will read `getPendingQueueItems()`, call `markSyncing()`, send `idempotency_key` + `payload` to FastAPI `/sync`, and call `markCompleted()`, `markRetryableFailure()`, or `markDeadLetter()` per server item result.
- **Known Limitations:**
  - Tested in `fake-indexeddb` (Vitest) rather than a live mobile browser.
  - Shared schemas (`docs/06-shared-data-schemas.md` / `ADR-012`) remain `DRAFT` pending team agreement.
