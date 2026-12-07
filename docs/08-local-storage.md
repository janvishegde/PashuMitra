# PashuMitra — IndexedDB Local Storage Foundation (`docs/08-local-storage.md`)

> **Task:** Day 2, Task 3 — IndexedDB Local Storage Foundation (Person A: App and Agent)  
> **Status:** Implemented, unit-tested (`fake-indexeddb`), linted, and built; live browser persistence check pending manual verification.

---

## 1. Database Architecture

Local browser persistence is implemented in `frontend/src/offline/` using **IndexedDB** wrapped by **Dexie.js** (`ADR-009`), completely decoupled from React components:

- `frontend/src/offline/types.ts` — Provisional TypeScript interfaces (`AnimalRecord`, `CaseRecord`, `VetRecord`, `SyncQueueItemRecord`), `LocalStorageError`, `generateUuid()`, `nowIsoUtc()`.
- `frontend/src/offline/db.ts` — `PashuMitraDB` Dexie subclass, singleton `db`, `createPashuMitraDB()`, and `ensureDbOpen()`.
- `frontend/src/offline/repositoryBase.ts` — Shared CRUD repository factory with error wrapping and primary-key preservation on updates.
- `frontend/src/offline/repositories.ts` — Typed repositories (`animalRepository`, `caseRepository`, `vetRepository`, `syncQueueRepository`).
- `frontend/src/offline/index.ts` — Public barrel export.
- `frontend/src/offline/offlineStorage.test.ts` — Vitest + `fake-indexeddb` unit test suite.

---

## 2. Database Name, Version & Stores

- **Database Name:** `pashumitra_local` (`PASHUMITRA_DB_NAME`)
- **Initial Version:** `1` (`PASHUMITRA_DB_VERSION`)

| Store | Primary Key | Indexes | Purpose |
| :--- | :--- | :--- | :--- |
| `animals` | `animal_id` | `household_id`, `species`, `gov_tag_id`, `updated_at` | Local animal profiles, ear-tag IDs, optional Person B metadata |
| `cases` | `case_id` | `animal_id`, `status`, `assigned_vet_id`, `family_approval_status`, `updated_at` | Livestock health concerns, separate farmer observations vs. optional Person C outputs |
| `vets` | `vet_id` | `role`, `is_available`, `is_simulated` | Cached vet/paravet directory (simulated in MVP) |
| `sync_queue` | `queue_item_id` | `&idempotency_key` (unique), `sync_status`, `entity_type`, `entity_id`, `created_at`, `updated_at` | Persistent outbox structure for future synchronization |

---

## 3. Provisional Schema Alignment & Deviations

All interfaces align with `docs/06-shared-data-schemas.md` (**DRAFT — NOT frozen**):
- Person B identification fields (`id_method`, `id_confidence`, `needs_user_confirmation`, `muzzle_embedding_ref`) are optional; embedding storage location remains undecided.
- Person C triage/RAG fields (`triage_urgency`, `triage_escalation_required`, `rag_guidance_text`, `rag_citations`, `rag_refusal_reason`) are optional; no diagnosis or prescription fields exist.
- `null` vs. `undefined` (missing) is preserved in stored objects.
- **Minor addition:** `SyncQueueItemRecord` includes `updated_at` alongside `created_at` to track queue state transitions cleanly.

---

## 4. Repository Functions

Each repository (`animalRepository`, `caseRepository`, `vetRepository`, `syncQueueRepository`) exposes:
- `create(input)` — Generates UUID (if not provided) and UTC timestamps, inserts via `table.add()`.
- `getById(id)` — Returns the record or `null` if not found.
- `list()` — Returns all records in the store.
- `update(id, patch)` — Verifies record exists (throws `LocalStorageError('NOT_FOUND')` otherwise), preserves primary key and `created_at`, updates `updated_at` where applicable, and saves via `table.put()`.
- `delete(id)` — Deletes by ID and returns `true` if deleted, `false` if missing.

---

## 5. Upgrade Strategy & Error Handling

- **Upgrade Strategy:** Future schema changes must increment `PASHUMITRA_DB_VERSION` and add a `.version(N).stores(...).upgrade(tx => ...)` block in `db.ts` without deleting existing user records.
- **Error Handling:** `ensureDbOpen()` wraps `database.open()` in `try/catch` and throws `LocalStorageError('DB_INIT_FAILED', ...)`. Repository operations wrap Dexie errors in `LocalStorageError('NOT_FOUND' | 'OPERATION_FAILED', ...)`.

---

## 6. Testing Performed & Results

Executed in `frontend/` on `2026-12-07`:
- `npm test` (`vitest run` with `fake-indexeddb/auto`): **1 file, 7 tests passed** (24ms):
  1. Database name, version (`1`), and 4 stores initialized.
  2. Animal create, retrieve, list, and delete (preserving `null` `gov_tag_id`).
  3. Case create and retrieve (keeping `farmer_observations` separate from optional triage outputs).
  4. Simulated Vet create and retrieve (`is_simulated: true`).
  5. SyncQueueItem create and retrieve (with `idempotency_key` and `retry_count: 0`, no sync executed).
  6. Update existing record without changing `animal_id` or `created_at`.
  7. Missing IDs return `null` on `getById`, `false` on `delete`, and throw `LocalStorageError('NOT_FOUND')` on `update`.
- `npm run lint` (`oxlint`): **0 warnings, 0 errors** (17 files).
- `npm run build` (`tsc -b && vite build`): **Passed** in 89ms.

---

## 7. Manual Browser Verification & Known Limitations

- **Manual Browser Check:** Run `cd frontend && npm run preview`, open Chrome DevTools → **Application → IndexedDB**, and verify `pashumitra_local` can be inspected once UI actions write to it.
- **Known Limitations:**
  - Tested against `fake-indexeddb` in Vitest rather than a live mobile browser.
  - Synchronization, retries, and offline queue processing are intentionally not implemented yet (Task 4).
  - Person B & C fields remain provisional until `docs/06-shared-data-schemas.md` (`ADR-012`) is agreed by the team.
