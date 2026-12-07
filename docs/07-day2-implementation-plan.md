# PashuMitra — Day 2 Implementation Plan & Readiness Audit (`docs/07-day2-implementation-plan.md`)

> **Project:** PashuMitra (TECH4BHARAT 2026 — Problem 6.2)  
> **Owner:** Person A (App & Agent)  
> **Status:** Planning & Readiness Audit — No Day 2 code implemented yet.

---

## 1. Current Implementation Baseline (Audited `2026-12-07`)

- **Frontend (`frontend/`):** React `19.3.1` + Vite `8.4.0` + TypeScript `~7.0.2` + `vite-plugin-pwa` `2.0.0` + `oxlint` `1.94.0`.
  - Implemented: Installable PWA shell (`AppHeader`, `HomePage`, `BottomNav`, `PlaceholderPage`, `manifest.webmanifest`, Workbox `sw.js`) and `Online`/`Offline` connectivity badge (`useOnlineStatus.ts`, `ConnectivityBadge.tsx`).
  - Not yet implemented: IndexedDB local storage, offline action queue, sync engine, unit/E2E tests.
- **Python Environment (`./pashumitra/`):** `Python 3.11.15` with `pip 26.3` and `setuptools 79.0.1` only.
- **Backend (`backend/`):** Does not exist yet.
- **Database / PostGIS:** `psql`, `postgres`, and `pg_isready` are not installed on the host `PATH`; `brew` and `Docker.app` (`/Applications/Docker.app/Contents/Resources/bin/docker`) are available.
- **Tests & Scripts:** No `tests/` directory, no `pytest`, and no frontend test runner (`vitest`) installed yet.
- **Git Status:** Branch `main` with `0` commits; `.gitignore`, `README.md`, `docs/`, `frontend/`, and `log.txt` are untracked.

---

## 2. Day 2 Readiness Classification

| Area | Classification | Rationale & Blocking Dependencies |
| :--- | :--- | :--- |
| **1. Frontend local storage** | **Blocked pending team decision** | Requires approval of `ADR-009` (IndexedDB via `idb` or `Dexie.js`). Once approved, can be implemented independently with provisional types. |
| **2. Offline action queue** | **Blocked pending team decision** | Depends on `ADR-009` (IndexedDB) and `ADR-010` (REST batch outbox + idempotency keys). Owned end-to-end by Person A once approved. |
| **3. Sync engine foundation** | **Ready with provisional interfaces** | Person A owns both client sync and backend sync endpoints, but `Animal`/`Case` payloads remain provisional until `ADR-012` is agreed; requires `ADR-008` (FastAPI) & `backend/` approval. |
| **4. PostgreSQL + PostGIS setup** | **Ready to implement independently** | `ADR-002` (PostgreSQL + PostGIS) is already **Source-specified** and Docker is available; confirm `backend/` folder approval before creating DB config/migrations. |
| **5. Animal and vet seed data** | **Ready with provisional interfaces** | Person A owns `Vet` (`is_simulated: true`) and can seed provisional `Animal` records without waiting for Person B's embeddings. |
| **6. Agent/backend integration** | **Blocked pending team decision** | Requires approval of `ADR-008` (FastAPI), `ADR-011` (explicit Python state machine), and `backend/` folder layout. |
| **7. Animal ID integration** | **Blocked pending Person B/C input** | Depends on Person B's quantised browser model, similarity thresholds, and `muzzle_embedding_ref` storage decision. |
| **8. Triage/RAG integration** | **Blocked pending Person B/C input** | Depends on Person C's emergency red-flag rules, RAG citations/refusals service, and `Case` schema sign-off. |

---

## 3. Shared Schema Draft Review (`docs/06-shared-data-schemas.md`)

> `docs/06-shared-data-schemas.md` remains **DRAFT — PENDING TEAM AGREEMENT** (`ADR-012`).

- **Provisional Fields Person A Can Implement:** `Queue Item` (all fields), `Vet` (all fields with `is_simulated: true`), `Animal` core fields (`animal_id`, `household_id`, `species`, `name_or_label`, `created_at`, `updated_at`), and `Case` coordination/approval fields (`case_id`, `animal_id`, `status`, `case_summary`, `assigned_vet_id`, `family_approval_status`, `action_history`, `latitude`, `longitude`).
- **Fields Requiring Person B Confirmation:** `Animal.id_method`, `id_confidence`, `needs_user_confirmation`, `gov_tag_id` fallback, `muzzle_embedding_ref` storage location, and STT output format for `Case.farmer_observations`.
- **Fields Requiring Person C Confirmation:** `Case.observed_red_flags`, `triage_urgency`, `triage_escalation_required`, `rag_guidance_text`, `rag_citations`, `rag_refusal_reason`, `Animal.vaccination_record_ids`, and evaluation fields in `action_history`.
- **Joint Cross-Team Decisions:** Client UUID v4 primary key vs. `client_id` + server ID, `null` vs. omitted-key policy, `schema_version` placement, and validation error code enum.
- **Tensions / Potential Contradictions Noted:**
  - `Queue Item` has both `queue_item_id` and `idempotency_key` — team should confirm if two separate UUIDs are needed or one suffices.
  - `docs/03-system-architecture.md` specifies on-device muzzle matching, while `docs/06-shared-data-schemas.md` leaves `muzzle_embedding_ref` cloud sync undecided.

---

## 4. Day 2 Person A Task Sequence (Offline-First Priority)

1. **Task 2.1 — Decision Sign-Off & Baseline Commit (Gate)**
   - *Goal:* Obtain approval for `ADR-008` (FastAPI), `ADR-009` (IndexedDB), `ADR-010` (Sync Protocol), `ADR-011` (Python State Machine), and `backend/` + `tests/` directory creation; optionally create initial Git commit.
2. **Task 2.2 — Frontend Local Storage (`frontend/src/offline/`)** *(Independent after `ADR-009`)*
   - *Goal:* Initialize IndexedDB stores for `animals`, `cases`, `vets`, and `sync_queue` using provisional TypeScript types matching `docs/06-shared-data-schemas.md`.
   - *Acceptance Criteria:* CRUD operations persist across page reload and browser restart; unit tests pass.
3. **Task 2.3 — Offline Action Queue (`frontend/src/sync/`)** *(Depends on 2.2 & `ADR-010`)*
   - *Goal:* Implement persistent outbox queue with UUID `idempotency_key`, `sync_status` transitions, retry counter, and pending count indicator in UI.
   - *Acceptance Criteria:* Offline mutations enqueue reliably; `4xx` errors move to `failed_validation`; mid-sync disconnect leaves unacknowledged items `pending`.
4. **Task 2.4 — PostgreSQL + PostGIS & Backend Skeleton (`backend/`)** *(Depends on 2.1)*
   - *Goal:* Provision local PostgreSQL + PostGIS (via Docker `postgis/postgis`), scaffold FastAPI app, DB models, migrations, and fictional `Vet` (`is_simulated: true`) + provisional `Animal` seed data.
   - *Acceptance Criteria:* `ST_DWithin` / nearest-vet query returns ranked simulated vets; health endpoint responds `200 OK`.
5. **Task 2.5 — Sync Engine Foundation (Client + Server)** *(Depends on 2.3 & 2.4)*
   - *Goal:* Connect frontend sync service to FastAPI `/sync` batch endpoint with idempotency deduplication and local state reconciliation.
   - *Acceptance Criteria:* Reconnecting after offline edits syncs once without duplicates even if retried twice.
6. **Task 2.6 — Agent State Machine Skeleton (`backend/app/agents/`)** *(Depends on 2.4)*
   - *Goal:* Implement `Understand → Plan → Act → Check → Continue` runner with `SIMULATED` vet dispatch/retry and non-bypassable `APPROVAL_GATE`, using provisional/mocked Person B & C adapters.
   - *Acceptance Criteria:* Emergency flag triggers vet lookup; vet no-response retries next nearest vet; gated actions block without explicit family approval.

---

## 5. Testing Strategy, Risks & Day 2 Checkpoint

### Testing Strategy
- **Frontend:** Add Vitest + `fake-indexeddb` to unit-test local storage persistence, queue state transitions, and retry/deduplication logic without needing a live backend.
- **Backend:** Add `pytest` + `httpx` to test FastAPI `/sync` idempotency, PostGIS nearest-vet queries, and agent state transitions (including approval gate enforcement and vet no-response retry).
- **Integration:** Test offline-create → online-sync → server-reconciliation end-to-end with simulated vets.

### Risks & Fallback Plans
- **Risk: Delayed `ADR-012` schema sign-off from Persons B/C.**
  - *Fallback:* Keep Person B/C fields behind typed adapter interfaces (`provisional`) so Person A's offline storage, sync queue, and agent state machine are unblocked.
- **Risk: Local PostgreSQL + PostGIS setup friction on macOS.**
  - *Fallback:* Use official `postgis/postgis` Docker container via `docker compose` for reproducible one-command startup.
- **Risk: Missing PWA icons.**
  - *Fallback:* Keep manifest functional; request/add 192×192 and 512×512 icons before final demo packaging.

### Required Before Day 2 Team Checkpoint
1. Working IndexedDB persistence + persistent offline action queue in PWA.
2. Running PostgreSQL + PostGIS instance with simulated `Vet` seed data and nearest-vet query.
3. End-to-end idempotent sync of provisional `Animal`/`Case` records on reconnect.
4. Joint review of `docs/06-shared-data-schemas.md` with Persons B and C to freeze `ADR-012`.
