# PashuMitra — Claude Implementation Backlog

> **Scope:** Unfinished work that can be completed through code, automated tests and local development. Anything needing a real phone, real animals, a domain expert, live credentials or a human decision is in [`MANUAL-VERIFICATION-REGISTER.md`](./MANUAL-VERIFICATION-REGISTER.md) (`MV-` IDs) and is referenced here as a dependency.
> **Parent document:** [`MASTER-PRODUCT-ROADMAP.md`](./MASTER-PRODUCT-ROADMAP.md) · **Audited:** `2026-12-08`
> **Nothing in this backlog has been started.** It was written during a documentation-only task; statuses reflect what already exists in the repository.

**Conventions**
- Status markers: ✅ Implemented · 🟡 Partial · 🧪 Simulated (build as a labelled simulation) · 📝 Planned. Defined in the master roadmap.
- Paths are relative to the repo root. `BE` = `backend/app/`, `FE` = `frontend/src/`. Python commands use the venv: `./pashumitra/bin/pytest`, `./pashumitra/bin/alembic`.
- "Tests" lists the automated tests that must exist before the task is called done. A task that needs a live service additionally needs the matching manual item.
- Do not rebuild existing features; extend the files named under "Files".

---

## Phase 1 — Foundation and Architecture

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-1.1 | PWA icons and manifest `icons` (192, 512, maskable) | — | ✅ (2026-12-08) | `frontend/public/`, `frontend/vite.config.ts` | Build test asserting manifest lists icons; precache includes them | Done: generated icons (`scripts/generate_icons.py`), manifest in `frontend/pwa-manifest.ts` with 192/512/maskable icons, apple-touch-icon, 4 tests. Icon artwork is a placeholder hoof print; final branding is a human choice. Real-phone install: MV-1.3. |
| BL-1.2 | CI pipeline | — | 🟡 (2026-12-08) | `.github/workflows/ci.yml` | CI runs `npm test`, `npm run lint`, `npm run build`, `pytest`, `alembic heads` | Written: `.github/workflows/ci.yml` (backend, backend-postgres, frontend jobs; YAML parses). **Never executed on GitHub** (nothing pushed). Verify on first push. |
| BL-1.3 | Backend lint, format and type checks | — | ✅ (2026-12-08) | `backend/pyproject.toml` (ruff, mypy) | Lint/type commands pass in CI | Done: ruff (`ruff check` clean; auto-fixed import order/typing imports) and mypy (clean, 28 files) configured in `backend/pyproject.toml`. `ruff format` is not enforced (10 files would reformat). |
| BL-1.4 | Documented API conventions (versioned paths, error envelope, pagination, id/timestamp formats, `null` vs omitted) | MV-1.2 | ✅ (2026-12-08) | `docs/`, `BE/schemas/`, `BE/main.py` exception handlers | Tests for the error envelope on 4xx/5xx | Done: `docs/15-api-conventions.md`; error envelope in `BE/core/errors.py` (legacy `detail` kept); 5 tests. Pagination and null/omitted rules are *proposed* until MV-1.2. |
| BL-1.5 | Live-PostGIS pytest profile | MV-1.1 | ✅ (2026-12-08) | `backend/tests/conftest.py`, `backend/docker-compose.yml` | Marker-gated suite runs migrations, seed and sync tests on PostgreSQL | Done and run: 4/4 pass on live PostGIS 16-3.4 (3 consecutive runs). Test bug found and fixed during the first run (varying payload). CI job still never executed on GitHub. |
| BL-1.6 | One-command dev setup (venv check, install, migrate, seed, run) | — | ✅ (2026-12-08) | `scripts/`, `README.md` | Script smoke test in CI | Done: `scripts/setup.sh` (venv-only; run successfully) and `scripts/check.sh` (all checks pass). |
| BL-1.7 | Refresh `docs/02` structure map and docs index to match reality | — | ✅ (2026-12-08) | `docs/02-repository-structure.md` (append correction section; do not delete history) | n/a (docs) | Done: correction section appended to `docs/02`; history preserved. |
| BL-1.8 | Record ADR status updates (ADR-008–011 implemented) | MV-1.2 | 🟡 (2026-12-08) | `docs/decisions/architecture-decisions.md` | n/a (docs) | Done: implementation-status table appended to the ADR file. **Approval not recorded** — formal sign-off is MV-1.2. |

## Phase 2 — Offline-First Storage and Synchronization

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-2.1 | Typed API client with env-based base URL, timeouts, error mapping | BL-1.4 | ✅ (2026-12-08) | `FE/services/apiClient.ts`, `frontend/.env.example` | Vitest with mocked `fetch` | Done: `FE/config.ts`, `FE/services/apiClient.ts` (+5 tests), Vite dev/preview proxy to `localhost:8000`, `frontend/.env.example`. Remaining: `syncService` still uses its own tested `fetch` call; retrofit onto the client later (optional). |
| BL-2.2 | Wire queue and `runSync` into the app (start-up, `online` event, manual retry, single-flight) | BL-2.1 | ✅ (2026-12-08) | `FE/offline/sync/`, `FE/App.tsx`, new `SyncProvider` | Test: going online triggers one sync; no concurrent runs | Done: `syncCoordinator.ts` (start, `online` event, new-work trigger, backoff retry, single-flight, drain loop), `defaultSyncCoordinator.ts`, `useSyncStatus.ts`; 14 tests. Browser-checked on desktop only; real phone still MV-2.2. Server must also allow the PWA origin (CORS) when hosted separately (BL-11.5). |
| BL-2.3 | Sync status indicator and pending count (`Synced`/`Pending`/`Syncing`/`Error`) with plain-language text | BL-2.2 | 🟡 (2026-12-08) | `FE/components/`, `FE/offline/queue/` | Component tests per state | Done: header `SyncStatusBadge` with plain-language states and a "Send now" button. Remaining: per-item list and dead-letter handling (BL-2.8); Kannada strings (BL-10.13); component-level tests (tests are logic-level; no DOM test runner installed). |
| BL-2.4 | Server→client pull (vets, own animals/cases) with cursor | BL-2.1, BL-11.2 | 🟡 (2026-12-08) | `BE/api/sync.py` (`GET /sync/changes`), `FE/offline/sync/` | API and client reconciliation tests | Change-feed endpoint; apply to Dexie without clobbering unsynced edits **Done (vets only):** `GET /api/v1/sync/vets` + `FE/offline/sync/vetPull.ts` (replace-cache, 10-min throttle, failure keeps cache; 3 FE tests + 1 live PostGIS test). **Remaining:** animals/cases pull needs auth/household isolation (BL-11.2); no cursor yet. |
| BL-2.5 | Conflict policy implementation (`version`/`updated_at` rules) | MV-2.1 | ⚠️ Superseded 2026-12-08 (replaced by BL-2.11, done 2026-12-09) | `BE/services/sync_service.py`, `FE/offline/` | Conflict matrix tests both sides | Implement chosen policy; `CONFLICT` result code **SUPERSEDED: owner rejected last-write-wins on 2026-12-08 (ADR-015). Code below is non-compliant and is to be replaced by BL-2.11.** What was built: `client_changed_at` columns (migration 0005), stale item → `superseded` (stored, replay = `duplicate`), future client clocks clamped to server now; client treats `superseded` as completed. 5 backend + 1 frontend tests; live check on PostGIS (newer accepted, older superseded). Remaining: conflict UI (BL-9.6); field-level merge not implemented (by design). |
| BL-2.6 | Action-type registry so new entities (vaccination, reminder, question, approval) plug into sync | — | ✅ backend (2026-12-08) | `BE/services/sync_service.py`, `FE/offline/types.ts` | Test unknown type → permanent error; each new type tested | Handler registry on both sides **Done:** `ACTION_HANDLERS` registry in `sync_service.py` (adding an action = one function + one dict entry; unknown type → `UNSUPPORTED_ACTION`). Frontend still passes `action_type` as a free string. New entity types come with their own phases. |
| BL-2.7 | Background sync where supported (Workbox/Background Sync) with safe fallbacks | BL-2.2 | 🟡 (2026-12-08) | `frontend/vite.config.ts`, `FE/sw/` | Unit tests for scheduling logic; feature-detect fallback | Implement; document unsupported browsers (real behaviour: MV-2.2) **Done:** sync also triggers when the app returns to the foreground (`visibilitychange`). **Not done:** true Background Sync (Workbox/SW; Chromium-only) — deferred; real behaviour is MV-2.2. |
| BL-2.8 | Dead-letter and failed-item handling UI; completed-item cleanup | BL-2.3 | ✅ (2026-12-08) | `FE/offline/queue/`, UI | Tests for retention and manual retry | Cleanup policy; "retry/discard" actions **Done:** `retryDeadLetter`, `discardDeadLetter`, `purgeCompleted` (7-day retention, run after successful syncs) + header `DeadLetterPanel` with Retry/Discard; 4 tests. Panel is logic-tested only (no DOM runner); English only until BL-10.13. |
| BL-2.9 | Blob/photo upload sync (chunked, resumable, idempotent) | BL-3.4 | 📝 | `BE/api/` (media), `FE/offline/sync/` | Upload retry/dedupe tests | Endpoint, storage choice (see ADR), client **Deferred to Phase 3** with BL-3.4 (no photo capture exists yet). |
| BL-2.10 | Dexie schema-upgrade tests | — | ✅ (2026-12-08) | `FE/offline/db.ts`, tests | Open v1 DB, upgrade, data preserved | Version migrations + tests **Done:** Dexie v2 adds `meta` store; `phase2.test.ts` opens a real v1 DB, upgrades, asserts animals and queue preserved. |
| BL-2.11 | Replace last-write-wins with version-based optimistic concurrency (ADR-015 replacement): integer `version` on animals and cases, `base_version` on updates, explicit `conflict` result with current server version, conflict records that preserve the losing version, never silently overwrite; remove or migrate `client_changed_at`/`superseded` | MV-2.1 (formal approval) | 🟡 (2026-12-09) | `BE/models`, `BE/services/sync_service.py`, new migration, `FE/offline/` | Conflict matrix tests both sides; stale update never overwrites; losing version retained | Provisionally authorised 2026-12-08; document strategy in `docs/16-sync-conflicts-and-pull.md`; UI is BL-9.6 | **Done:** `version` on animals/cases, `base_version` on items, `conflict` result with server version and record, `sync_conflicts` table (losing payload kept), conflict replay stays a conflict, migration 0009 (run on live PostgreSQL), client sends chained base versions and keeps conflicts in Dexie v4 `conflicts`. 8 backend + 3 frontend tests; live curl check. **Not done:** resolution UX and conflict list/resolve API (BL-9.6, undecided).

## Phase 3 — Animal Identification and Digital Animal Records

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-3.1 | `Household` table/model/API and FK from animals; local repository | BL-1.4 | 📝 (bare `household_id` UUID exists) | `BE/models/household.py`, new migration, `FE/offline/repositories.ts` | Model, migration, API and sync tests | Add entity; backfill strategy |
| BL-3.2 | Animal registration UI (species, name/local id, tag, characteristics) writing to IndexedDB + queue | BL-2.2, BL-3.1 | 🟡 (2026-12-08) | `FE/pages/know/`, forms | Component + offline-create-then-sync tests | Form, validation, queue integration **Done:** `animals/animalService.ts` (validation, tag normalisation, save + queue in one transaction, stable local household id in `meta`), `pages/KnowPage.tsx` (form + list), 10 tests; checked in desktop browser (save, duplicate-tag message, sync badge). **Remaining:** characteristics fields, Kannada text, component tests, real phone. Species limited to cattle/buffalo (ADR-014). |
| BL-3.3 | Animal list and individual profile screens | BL-3.2 | 🟡 (2026-12-08) | `FE/pages/know/` | Component tests; reload persistence | Screens with history sections **Done:** animal list (newest first, live). **Remaining:** individual profile screen and history sections. |
| BL-3.4 | Photo capture (camera/file), compression, Blob storage in IndexedDB | — | 📝 | `FE/offline/`, `FE/components/CameraCapture.tsx` | Unit tests with fake blobs; permission-denied handling (real camera: MV-3.2) | Component; storage schema |
| BL-3.5 | Identification adapter interface, structured unavailable result, threshold decision logic (auto-match / confirm / unknown) with a deterministic mock matcher | — | ✅ (2026-12-08) | `FE/identification/` | Threshold boundary tests; "never auto-assign below threshold" | Interfaces; mock; decision function **Done:** `identification/identification.ts`: `decide()` (match / confirm / unknown / unavailable; ambiguous top-two → confirm), `Identifier` adapter, `unavailableIdentifier`; 8 tests. Thresholds 0.92/0.80/0.05 are **placeholders, not validated** (MV-3.3). No deterministic mock matcher UI wiring yet. |
| BL-3.6 | Embedding storage and cosine matching over enrolled references (mock vectors) | BL-3.5 | 🟡 (2026-12-08) | `FE/identification/matcher.ts`, Dexie table | Matching correctness and tie/duplicate tests | Reference-image management **Done:** `cosineSimilarity`, `rankCandidates` (best per animal) tested on mock vectors. **Remaining:** Dexie embedding table and reference-image management. |
| BL-3.7 | Real quantised model runtime integration (e.g. ONNX/TF.js) | MV-3.3, BL-3.5 | 📝 | `FE/identification/`, service-worker caching of model | Load/inference tests with a tiny fixture model | Wire model file and preprocessing |
| BL-3.8 | Confirmation, unknown-animal and duplicate-animal flows | BL-3.6 | 📝 | `FE/pages/know/` | Flow tests; uncertain result never assigns silently | UI states and persistence of the decision |
| BL-3.9 | Government tag fallback with duplicate-tag detection (client and server) | BL-3.2 | ✅ (2026-12-08) | `BE/models/animal.py`, validation | Duplicate tag → clear error test | Unique/validated constraint; UI messaging **Done:** client check (normalised, local) and server check in `animal.upsert` → `permanent_error / DUPLICATE_TAG` (1 test). Check is not a DB unique constraint, so two simultaneous first-time uploads of the same tag from different devices could both pass (documented risk). Tag format unverified (MV-3.x). |
| BL-3.10 | Vaccination record model, API, sync type and UI | BL-2.6, BL-3.3 | 📝 | `BE/models/vaccination.py`, migration, `FE/offline/` | Model/API/sync/offline tests | Entities; schedule display |
| BL-3.11 | Breeding record model, API, sync type and UI | BL-2.6, BL-3.3 | 📝 | `BE/models/breeding.py`, migration | Same as above | Entities and UI (PDF lists breeding-cycle tracking as "later" for MVP) |
| BL-3.12 | Record update history/versioning for animals | BL-3.3 | 📝 | `BE/models/`, audit table | History append tests | Audit tables and views |
| BL-3.13 | Embedding enrolment sync (only if MV-3.5 decides it is synced) | MV-3.5, BL-2.6 | 📝 | `BE/api/`, `FE/offline/sync/` | Idempotency tests | Conditional on privacy decision |
| BL-3.14 | Identification evaluation harness (top-1, false-accept rate) | MV-3.1 | 🟡 (2026-12-09) | `scripts/eval_identification.py` | Metric calculation unit tests on fixtures | Script and report format | **Done:** `app/evaluation/metrics.py` (top-1, false-accept/reject, unknown rejection, threshold sweep) with hand-computed tests. **Not done:** CLI script and real data (MV-3.1).

## Phase 4 — Voice and Multilingual Interaction

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-4.1 | Language selection setting persisted locally | BL-10.13 | ✅ (2026-12-08) | `FE/settings/` | Persistence test | Setting + default language **Done:** `i18n/i18n.ts` language store persisted in the `meta` table, default Kannada (ADR-014), selector on the KNOW screen; 4 tests. |
| BL-4.2 | STT adapter interface; browser Web Speech implementation; structured `unavailable`/`permission_denied`/`no_speech` errors | MV-4.1 | 🟡 (2026-12-08) | `FE/voice/stt.ts` | Adapter tests with mock recogniser | Interface, implementation, error taxonomy **Done:** `voice/stt.ts` (browser SpeechRecognition adapter, error taxonomy, single-listen guard) + 5 mock tests. **Not verified:** real recognition quality, especially Kannada, and whether it works offline (browser STT usually needs internet) — MV-4.1/4.2/4.3. |
| BL-4.3 | TTS adapter with voice-availability detection and text fallback | MV-4.1 | 🟡 (2026-12-08) | `FE/voice/tts.ts` | Tests with mocked `speechSynthesis` | Adapter; "no voice for language" fallback **Done:** `voice/tts.ts` (voice detection by language; refuses to speak in the wrong language) + 3 mock tests. **Not wired:** nothing is read aloud yet (no answers exist until Phase 5). No Kannada voice was found in the desktop browser used for checking. |
| BL-4.4 | Voice UI (mic button, permission flow, listening/processing/error states, replay, accessible labels) | BL-4.2, BL-4.3 | 🟡 (2026-12-08) | `FE/components/VoiceInput.tsx` | Component state tests (real mic: MV-4.2) | Component and states **Done:** `components/VoiceInput.tsx` mic button (listening/stop, permission-denied, no-speech, unavailable messages), used for the animal name on KNOW. Shown only; real mic untested (MV-4.2); no component tests. |
| BL-4.5 | Saved-question queue when STT/RAG needs connectivity (sync type `question.submit`) | BL-2.6 | 🟡 (2026-12-09) | `FE/offline/`, `BE/api/` | Offline save → sync → answer-available tests | Entity, queue type, "will answer later" UX | **Done differently:** saved questions live in a Dexie `questions` table (v3) and are answered by `answerPending` on open/`online` event instead of a sync-batch action, because an answer is a response, not an entity write. 4 tests. Not tested on a real phone.
| BL-4.6 | Voice test framework (mock adapters, WER calculator, fixtures) | MV-4.3 | 🟡 (2026-12-08) | `scripts/`, `FE/voice/__tests__` | WER unit tests | Utilities **Done:** `voice/wer.ts` + 3 tests. Recorded-audio fixtures need MV-4.3. |
| BL-4.7 | Backend STT proxy adapter (only if cloud STT chosen) | MV-4.1 | 📝 | `BE/services/stt.py` | Mocked-provider tests | Adapter; key via env; never log audio |
| BL-4.8 | Tap-based symptom/checklist fallback sharing the triage data model | BL-5.1 | 📝 | `FE/pages/watch/` | Component tests | UI |
| BL-4.9 | Provider-independent speech adapter registry: browser recognition first, text always available, cloud/on-device providers interchangeable; no paid service or credentials; make no Kannada reliability claim until MV-4.2/4.3 pass | MV-4.1 | ✅ (2026-12-09) | `FE/voice/` | Adapter contract tests with a fake provider | Partly built (browser STT/TTS adapters); add registry and selection (ADR-017) | **Done:** `FE/voice/providers.ts` registry (preference order, availability, `kannada: 'unverified'`), recorded-audio adapter with injected recorder/transcriber, VoiceInput uses it. 9 tests. No cloud provider is wired: none chosen (MV-4.1).

## Phase 5 — Veterinary Intelligence, Triage, RAG and Reminders

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-5.1 | Rule-based triage engine (data-driven rules file, on-device, deterministic) with rules marked `unreviewed` until MV-5.1 | — | 🟡 (2026-12-08) | `FE/triage/`, `shared/triage-rules.json` | Rule fixtures; every urgent fixture escalates; no diagnosis text emitted | Engine and rule schema **Done:** `FE/triage/triage-rules.json` (10 yes/no/not-sure warning-sign questions, English + Kannada text, marked `unreviewed`), `triage.ts` engine, 12 tests (every urgent question escalates; no diagnosis/medicine/dose wording in the rules file). **Not done:** veterinary review of the questions (MV-5.1) — the rule content is my draft; shared rules file for the backend. |
| BL-5.2 | Emergency checklist UI (voice or taps), spoken "call a vet now" | BL-5.1, BL-4.4 | 🟡 (2026-12-08) | `FE/pages/watch/` | Component tests; works offline | UI **Done:** `pages/WatchPage.tsx` tap checklist (works offline), result card with call-a-vet message in the chosen language, draft notice; checked in desktop browser. **Not done:** voice answering, spoken result (TTS not wired), component tests. |
| BL-5.3 | Urgency classification written to `Case.triage_metadata` and queued | BL-5.1, BL-2.6 | ✅ (2026-12-08) | `FE/offline/`, `BE/services/sync_service.py` | Sync test with triage payload | Define payload; persist **Done:** `triage/triageCase.ts` saves a case + queued `case.upsert` with `triage_metadata` (no diagnosis fields, records rules version and reviewed=false); backend sync test confirms the metadata is stored. Incomplete checklists are refused. |
| BL-5.4 | Safe handling of incomplete information (ask, never assume) | BL-5.1 | ✅ (2026-12-08) | triage engine | Tests for missing answers | Behaviour + UX **Done:** unanswered → `incomplete` (never `monitor`); "not sure" on an urgent sign escalates to urgent; 4 tests. |
| BL-5.5 | Backend triage validation mirror with shared fixtures (same results client/server) | BL-5.1 | ✅ (2026-12-09) | `BE/services/triage.py` | Cross-language fixture parity tests | Port; parity test | **Done:** `BE/services/triage.py`, 25 shared fixtures in `shared/triage-fixtures.json` run by pytest and vitest, rules-file equality test. Fixtures hand-derived; rules unreviewed (MV-5.1).
| BL-5.6 | Knowledge-base ingestion pipeline (parse, chunk, embed, store with source metadata) | MV-5.2 | 🟡 (2026-12-09) | `BE/services/rag/ingest.py`, migration (vector store per ADR) | Ingestion tests on fixtures | Pipeline; vector store decision recorded as ADR | **Done:** chunking, ingest, BM25 lexical retrieval. **Not done:** embeddings/semantic search, PDF/HTML parsing; no real corpus.
| BL-5.7 | RAG answer API: retrieval, grounded answer, citations, uncertainty statement, refusal; LLM behind an adapter with a mock | BL-5.6 | 🟡 (2026-12-09) | `BE/api/rag.py`, `BE/services/rag/` | Citation-required test; refusal tests; mock LLM | Service and API | **Done:** `POST /api/v1/rag/answer` with guard, verified-only retrieval, citations, uncertainty text, refusal, extractive fallback, citation validation and unsafe-output check. Tested with mocks and live API on PostgreSQL. **Not done:** real model, Kannada retrieval quality.
| BL-5.8 | Unsupported and unsafe question detector (diagnose, prescribe, dosage) | — | 🟡 (2026-12-08) | `BE/services/rag/guard.py` | Adversarial prompt suite | Detector (shares logic with BL-6.7) **Done:** `BE/services/rag/guard.py` refuses diagnosis, prescription and dosage requests (English regex), 14 tests. **Limits:** English only; pattern-based so rephrased or Kannada requests can slip through; not yet connected to any answer endpoint (none exists). |
| BL-5.9 | Knowledge source management (registry with title, URL, licence, version) | MV-5.2 | 🟡 (2026-12-09) | `BE/models/knowledge_source.py` | CRUD tests | Model/API | **Done:** register/list/review endpoints. **Not done:** edit/delete, authentication on review (reviewer is a typed name).
| BL-5.10 | Reminder rule engine (vaccination/breeding schedules from species, age, records) | BL-3.10, MV-5.3 | 📝 | `shared/reminder-rules.json`, `FE/reminders/`, `BE/services/reminders.py` | Date-math tests including time zones/leap years | Engine; rules marked `unreviewed` |
| BL-5.11 | Reminder storage, status/history, local notifications, offline availability | BL-5.10 | 📝 | Dexie table, service worker | Tests with fake timers; notification permission paths (real device: MV-5.4) | Entities and notification logic |
| BL-5.12 | Scripted safety evaluation suite (urgent recall, refusals, no-diagnosis) | BL-5.1, BL-5.7 | 🟡 (2026-12-09) | `tests/safety/`, `scripts/` | The suite itself | Scenarios and metrics report | **Done:** `tests/safety/` 13 unsafe and 6 safe English prompts, one strict xfail for a known gap. Not a Kannada suite; not a model-output suite beyond the answer-service checks.
| BL-5.13 | RAG citation-correctness evaluation | BL-5.7 | 🟡 (2026-12-09) | `scripts/eval_rag.py` | Metric unit tests | Script | **Done:** citation precision/recall and decline-rate metrics with tests. **Not done:** script and a gold set from vets.
| BL-5.14 | Knowledge source registry with provenance: per-document source, URL, version, licence, retrieval date; separate verified documents from pending veterinary review; candidate sources DAHD (GoI), ICAR, NDDB, Karnataka AH&VS Dept, KVAFSU | MV-5.7 | ✅ (2026-12-09) | `BE/services/rag/`, models, migration | Registry tests; unverified documents never served as verified | No document is approved yet; do not invent guidance (ADR-018) | **Done:** `knowledge_sources` and `knowledge_chunks` tables (migration 0008, run on live PostgreSQL), PENDING_VET_REVIEW by default, only VERIFIED sources retrieved, reviewer name recorded. No real document ingested; none approved (MV-5.7).
| BL-5.15 | Hosted-model adapter with provider-independent configuration (no hardcoded key, no purchased credits), citations and provenance returned with answers, mock provider for all tests | MV-5.6 | 🟡 (2026-12-09) | `BE/services/rag/`, `core/config.py` | Tests run only against the mock provider | Provider and budget pending (ADR-018) | **Done in code:** `rag/llm.py` Null/Mock/OpenAI-compatible providers, config from env, no key in repo, errors never leak key or body. **Not done:** never run against a real model (MV-5.6).

## Phase 6 — Intelligent Agent Orchestration

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-6.1 | Derive planning inputs (urgency, approval needs) from case/triage output instead of caller-supplied booleans | BL-5.3 | ✅ (2026-12-08) | `BE/agents/orchestrator.py`, `BE/schemas/agent.py` | Planner unit tests per case scenario | Planner module; keep flags only as test overrides **Done:** the planner treats a case whose `triage_metadata.urgency` is `urgent` as urgent; caller flags can only add caution; 2 tests. Money/legal/personal-data approval flags are still caller-supplied (no source of truth for them yet). |
| BL-6.2 | Action executor registry (action type → handler; `SIMULATED` handlers) | BL-6.3 | 📝 (✅ `/outcome` records results; nothing executes) | `BE/agents/executors/` | Executor tests; duplicate execution blocked | Registry and first handlers |
| BL-6.3 | Revise state model so vet "awaiting response → retry next vet" is non-terminal (today `ESCALATED` is terminal); record as ADR change | — | ✅ (2026-12-08) | `BE/agents/state_machine.py`, migration, `docs/decisions/` | Transition-table tests; resume-from-waiting tests | Design, ADR, implement, migrate **Done (ADR-016):** urgent runs now wait in `WAITING_FOR_EXTERNAL_RESPONSE` (`awaiting_vet`) instead of ending in terminal `ESCALATED`; new `POST /agent/runs/{id}/external-response` (`vet_accepted` / `vet_declined` / `no_response`): decline or silence tries the next vet up to `retry_limit`, then `ESCALATED` = hand-over to the farmer to call a vet directly. No migration needed (states are strings). 6 tests + live PostGIS test. Vet contact is simulated; no real vet is ever contacted. |
| BL-6.4 | UNDERSTAND step retrieves animal, case and prior-run history (case memory) | BL-3.12 | 📝 | `BE/agents/context.py` | Context-assembly tests | Retrieval with consent filter |
| BL-6.5 | Resume after interruption; per-state deadlines/timeouts; worker tick | BL-6.3 | 🟡 (2026-12-08) | `BE/agents/`, scheduler | Time-travel tests with injected clock | Resume endpoint and scheduler **Done:** a persisted run can be read back and continued after a restart (tested on SQLite and PostGIS). **Not done:** timeouts/deadlines and a worker tick (a vet that never answers waits forever until someone posts `no_response`). |
| BL-6.6 | Approval records carry approver identity, timestamp and action hash | BL-8.1, BL-11.1 | 📝 | `BE/agents/`, `BE/models/approval.py` | Approval-binding tests | Shared with Phase 8 |
| BL-6.7 | Harden safety guard (normalisation, word boundaries to avoid false positives like "undiagnosed", paraphrase coverage, plain "dosage") | MV-6.1 | ✅ (2026-12-08) | `BE/agents/orchestrator.py` (`PROHIBITED_TERMS`) | Allow/deny corpus; bypass attempts | Replace substring matching; keep existing tests green **Done:** substring matching replaced by whole-word matching plus the question guard (`find_prohibited_term`): blocks plain "dosage", "dose", paraphrases like "what dose of antibiotic"; allows "undiagnosed"; 7 tests. **Limits:** English only; pattern based (MV-6.1 review still open). |
| BL-6.8 | Integration adapters for identification, triage/RAG, reminders and vet coordination (typed, mockable) | BL-3.5, BL-5.1, BL-5.7, BL-7.2 | 📝 | `BE/agents/adapters/` | Adapter contract tests | Interfaces, mocks, wiring |
| BL-6.9 | Guard against duplicate concurrent runs for the same case/action | — | ✅ (2026-12-08) | `BE/agents/orchestrator.py`, DB constraint | Concurrency test | Unique active-run rule **Done:** app check (409) plus a partial unique index `uq_agent_runs_one_active_per_case` (migration 0006) so the database refuses a second unfinished run per case, verified on PostGIS. |
| BL-6.10 | End-to-end workflow tests (emergency, approval-required, rejected, retry, resume) | BL-6.2, BL-6.8 | 🟡 (2026-12-08) | `backend/tests/test_agent*.py` | The tests | Extend suite **Done:** 21 agent tests now cover emergency, approval-required, rejected, retry, vet loop, exhaustion, duplicate runs and resume. **Not done:** workflows spanning identification/RAG/reminders (those adapters do not exist). |
| BL-6.11 | Agent tests on live PostgreSQL | BL-1.5, MV-1.1 | ✅ (2026-12-08) | tests | Marker-gated suite | Run and fix **Done:** vet loop, resume and the unique-run index run against live PostGIS (2 marker tests); the whole backend suite passes there (73). The older approval/outcome tests still run on SQLite only. |

## Phase 7 — Veterinary Discovery and Care Coordination

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-7.1 | Vet/paravet directory API (list, get, register/update) and profile fields (languages, species, hours) | BL-11.3 | 🟡 (`Vet` model ✅) | `BE/api/vets.py`, `BE/models/vet.py`, migration | API tests | Endpoints, model extension |
| BL-7.2 | Nearest-vet query (`ST_DWithin` + `ST_Distance`, ranked, filters on availability/species) and API | MV-1.1, BL-1.5 | ✅ (2026-12-08) | `BE/services/vet_search.py` | Ranking tests on PostgreSQL; boundary cases | Query, endpoint **Done:** `GET /api/v1/vets/nearby` (`ST_DWithin` + `ST_Distance` on geography; filters role/availability/radius up to 200 km/limit; input validated; location not stored). Live PostGIS test checks ranking, filters, bounds; 9 validation tests. |
| BL-7.3 | Consent-gated location capture and storage on case | BL-11.4 | 📝 | `FE/`, `BE/models/` | Consent-required tests (real GPS: MV-7.2) | Capture UI; consent record **Partly:** the ACT screen asks explicit consent before reading GPS and does not store it. Storing location on a case, with a consent record, is not built. |
| BL-7.4 | Case summary generator (animal, symptoms, location, history only if consented) | BL-6.4, BL-7.3 | 📝 | `BE/services/case_summary.py` | Snapshot tests; consent filtering | Generator and template |
| BL-7.5 | Simulated contact/SMS adapter with delivery records, labelled `SIMULATED` | — | 🧪 | `BE/services/notify/simulated.py`, `contact_requests` table | Labelled-in-payload tests | Adapter interface + simulation |
| BL-7.6 | Vet response tracking and a response simulator endpoint | BL-7.5 | 🧪 | `BE/api/` | Response transitions | Entities and simulator |
| BL-7.7 | No-response timeout → retry → next-nearest-vet fallback | BL-6.3, BL-6.5, BL-7.2, BL-7.6 | 📝 | `BE/agents/`, scheduler | Fallback ordering and exhaustion tests | Orchestration |
| BL-7.8 | Coordination history (who was contacted, when, outcome) | BL-7.5 | 📝 | `BE/models/`, API | History tests | Entities |
| BL-7.9 | Map UI for vet discovery (Leaflet/OSM; offline tile decision recorded) | BL-7.2 | 📝 | `FE/pages/act/` | Component tests with mocked tiles (real device: MV-7.3) | Map, markers, distance list **Not done:** no map; the ACT screen shows a distance-ranked list (tiles need a download/offline decision). |
| BL-7.10 | Paravet-assisted coordination (acting on behalf of a household with consent) | BL-9.3 | 📝 | `BE/`, `FE/` | Permission tests | Flow |
| BL-7.11 | Offline vet cache and client-side nearest-by-Haversine fallback | BL-2.4 | ✅ (2026-12-08) | `FE/offline/` | Distance-ordering tests | Cache and fallback **Done:** `vets/nearbyVets.ts` falls back to the saved vet list with Haversine when the server is unreachable (labelled approximate); matches live PostGIS within 0.5% (2.24 vs 2.23 km, 28.33 vs 28.19 km); 10 tests. Caveat: the saved list is only as fresh as the last pull. |
| BL-7.12 | Real SMS provider adapter interface (no implementation until MV-7.4) | MV-7.4 | 📝 | `BE/services/notify/` | Contract tests with fake provider | Interface only |
| BL-7.13 | Extend simulated vet seeds beyond central Bengaluru to the nearby districts in ADR-014 (still fictional, `SIMULATED`) | BL-7.2 | ✅ (2026-12-08) | `BE/services/seed_vets.py` | Seed idempotency and coverage tests | Add fictional entries per district **Done:** 9 fictional seeds across Bengaluru and the 5 other ADR-014 districts, all `(SIMULATED)`; seeded into dev DB (6 new). Doddaballapur stands in for Bengaluru Rural; coordinates are approximate town centres. |
| BL-7.14 | Real veterinary directory ingestion from authorised public directories or consenting partners only; fictional entries stay labelled `SIMULATED`; no invented contacts, no scraping of private data | MV-7.5 | 📝 | `BE/services/`, docs | Provenance field tests | Blocked on MV-7.5 (ADR-021) |
| BL-7.15 | Record every vet contact attempt and outcome (ADR-016 safeguard 3); never imply help is dispatched when it is not; farmer instruction never delayed | BL-7.8, BL-7.5 | 📝 | `BE/models`, `agents/orchestrator.py`, `FE/pages/ActPage` | Attempt log tests; wording tests | Needed for ADR-016 compliance |

## Phase 8 — Family Approval and Insurance Assistance

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-8.1 | Approvals table/API (approver, decision, timestamp, action id + hash, reason) | BL-11.1, MV-8.1 | 🟡 (2026-12-08) | `BE/models/approval.py`, `BE/api/approvals.py` | Binding and tamper tests | Entity and endpoints; migrate agent to use it **Done:** append-only `approvals` table (migration 0007) with action id, SHA-256 action hash, decision, approver name, timestamp, reason; the agent approval now writes to it and requires `approver_label`. **Not done:** the approver name is typed text and `approver_verified` is always false — real identity needs auth (BL-11.1) and the "who counts as family" decision (MV-8.1). |
| BL-8.2 | Approval dashboard UI (pending list, action details, case context, approve/reject) | BL-8.1, BL-2.2 | 🟡 (2026-12-08) | `FE/pages/act/` | Component tests; offline queueing behaviour | UI **Done:** `ApprovalsPanel` on the ACT screen: pending list with action, case context and SIMULATED label, name field, approve/reject; online only; checked against the live backend in the browser. **Not done:** component tests, claim screens, comprehension testing (MV-8.3). |
| BL-8.3 | Reconfirmation when the action changes after approval | BL-8.1 | ✅ (2026-12-08) | `BE/agents/` | Hash-change invalidates approval | Logic **Done:** execution and claim submission verify the stored hash against the current action/claim; any change after approval blocks it until re-approved (4 tests, one on PostGIS). |
| BL-8.4 | Approval history and audit trail view | BL-8.1 | 🟡 (2026-12-08) | API + UI | History tests | Views **Done:** `GET /agent/runs/{id}/approvals` and `/claims/{id}/approvals` (full decision history). **Not done:** a history view in the app. |
| BL-8.5 | Claim, claim-draft and document models | MV-8.2 | ✅ (2026-12-08) | `BE/models/claim.py`, migration | Model tests | Entities (draft vs submitted state) **Done:** `claims` table; statuses are only `draft` and `submitted_simulated` (no real-submission state exists). Claim fields follow what PashuMitra knows, not a real insurer form (MV-8.2). |
| BL-8.6 | Claim draft generator from case and animal history | BL-8.5, BL-6.4 | 🟡 (2026-12-08) | `BE/services/claims.py` | Snapshot tests | Generator **Done:** draft built from case and animal (species, name, ear tag, observations, urgency) plus four family-entered fields; lists what is missing. **Not done:** vaccination/breeding history (does not exist), consent filter, PDF/JSON export. |
| BL-8.7 | Supporting-document checklist and attachment storage | BL-8.5 | 📝 | API + storage | Checklist tests | Implementation |
| BL-8.8 | Claim review UI and draft export (PDF/JSON) | BL-8.6 | 📝 | `FE/pages/act/` | Component and export tests | UI/export |
| BL-8.9 | Simulated claim submission and status tracking, clearly labelled | BL-8.1, BL-8.5 | 🧪 ✅ (2026-12-08) | `BE/services/claims_sim.py` | "Cannot submit without approval" tests | Adapter **Done:** `submit-simulated` needs the latest decision to be an approval of the current contents and a complete claim; result is labelled SIMULATED with a `SIM-` reference. No status tracking beyond that. |
| BL-8.10 | Approval-bypass prevention suite | BL-8.1 | 🟡 (2026-12-08) | `backend/tests/` | The suite | Extend to claims and API paths **Done:** 17 tests now cover claims and the agent path (no approval, rejection, latest decision wins, edit after approval, finished claims immutable, plan tampering). Not a full audit of every API path. |
| BL-8.11 | Household owner/admin approval role: one named owner approves; action-specific, identity plus timestamp, explicit approve/reject, no reuse across actions; data model extensible to delegated family members; typed-name stays simulation until real auth | BL-11.1, MV-8.1 | 📝 | `BE/models/approval.py`, `services/approvals.py` | Role and reuse tests | Provisionally authorised (ADR-019) |

## Phase 9 — Offline and Assisted Community Workflows

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-9.1 | Integrated offline workflows (register, profile, schedule, case creation, checklist all work with no network) | BL-3.2, BL-5.2, BL-5.11 | 📝 | `FE/` | Offline integration tests with `fake-indexeddb` and offline `fetch` | Integration and fixes |
| BL-9.2 | Restart-recovery tests for every queued action type | BL-2.6 | 🟡 (queue recovery ✅) | `FE/offline/` tests | Simulated reload tests | Extend |
| BL-9.3 | Paravet mode: switch household, batch entry, batch sync | BL-3.1, BL-11.3 | 📝 | `FE/pages/paravet/`, `BE/api/sync.py` | Isolation and batch tests | Mode and UI |
| BL-9.4 | Household isolation locally and on the API | BL-11.2 | 📝 | `FE/offline/`, `BE/` | Cross-household access denied tests | Scoped repositories |
| BL-9.5 | Consent records for assisted data entry | BL-11.4 | 📝 | `BE/models/consent.py` | Consent-required tests | Entity/flow |
| BL-9.6 | Conflict-handling UI | BL-2.5 | 📝 | `FE/` | Component tests | UI |
| BL-9.7 | Offline E2E scenarios (browser offline emulation) | BL-11.8 | 📝 | `tests/e2e/` | The scenarios | Playwright specs |
| BL-9.8 | Cooperative aggregate endpoints (coverage, case counts; no household-identifying data) | BL-11.3 | 📝 | `BE/api/coop.py` | Privacy and aggregation tests | Queries |
| BL-9.9 | Basic outbreak map (PostGIS aggregation + map layer) | BL-9.8, BL-7.9 | 📝 | `BE/`, `FE/` | Aggregation tests on PostgreSQL | MVP-level map |

## Phase 10 — User Experience and Interface

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-10.1 | Design tokens and base components (buttons, cards, forms, large touch targets) | — | 🟡 (basic CSS exists) | `FE/index.css`, `FE/App.css`, `FE/components/` | Component tests | Tokenise; extract components |
| BL-10.2 | Main dashboard (today's reminders, pending approvals, sync state, alerts) | BL-10.1 | 🟡 (home page shows "Coming Soon") | `FE/pages/HomePage.tsx` | Component tests | Replace placeholders with live data |
| BL-10.3 | KNOW screens (see BL-3.2, 3.3, 3.8) | Phase 3 | 📝 | `FE/pages/know/` | Component tests | Assemble |
| BL-10.4 | WATCH screens (voice assistant, triage, reminders, knowledge assistant) | Phases 4–5 | 📝 | `FE/pages/watch/` | Component tests | Assemble |
| BL-10.5 | ACT screens (cases, vet discovery, coordination, approvals, claims) | Phases 6–8 | 📝 | `FE/pages/act/` | Component tests | Assemble |
| BL-10.6 | Notification centre | BL-5.11 | 📝 | `FE/` | Component tests | UI |
| BL-10.7 | Settings (language, voice, data/privacy) | BL-4.1 | 📝 | `FE/pages/settings/` | Persistence tests | UI |
| BL-10.8 | `SIMULATED` badges on every simulated action, message and result | BL-7.5, BL-8.9 | 📝 | shared component | Rendering test wherever a simulated payload appears | Component and usage |
| BL-10.9 | Loading, empty, error and confirmation patterns | BL-10.1 | 📝 | `FE/components/` | Component tests | Patterns and usage |
| BL-10.10 | Accessibility (contrast, focus order, ARIA, reduced motion) | BL-10.1 | 📝 | `FE/` | `axe`-based tests in CI (human audit: MV-10.2) | Fixes |
| BL-10.11 | Responsive mobile layouts (small, low-DPI screens) | BL-10.1 | 🟡 | `FE/` CSS | Viewport snapshot tests | Complete |
| BL-10.12 | Agent run viewer (state, history, approvals) | BL-8.2 | 📝 | `FE/pages/act/` | Component tests | UI |
| BL-10.13 | i18n framework and string externalisation | — | 🟡 (2026-12-08) | `FE/i18n/` | Missing-key tests | Framework; English baseline (translations: MV-10.3) **Done:** typed string table, `translate()` with English fallback, `missingKeys()`; KNOW screen fully externalised. **Remaining:** other screens, form validation messages (still English), Kannada draft is **unreviewed** (MV-10.3). |

## Phase 11 — Integration, Security and Testing

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-11.1 | Authentication (user model, login method per MV-11.1, sessions/tokens) | MV-11.1 | 📝 | `BE/core/security.py`, `BE/models/user.py`, migration | Auth tests | Implement and protect routes |
| BL-11.2 | Household-level authorization on sync and agent endpoints | BL-11.1, BL-3.1 | 📝 | `BE/api/`, dependencies | Cross-household denial tests | Policy layer |
| BL-11.3 | Roles and permissions (household member, paravet, vet, cooperative) | BL-11.1, MV-11.2 | 📝 | `BE/core/` | Permission matrix tests | Implement |
| BL-11.4 | Consent management (location, history sharing, external submission) | BL-11.1 | 📝 | `BE/models/consent.py`, API, UI | Consent-enforcement tests | Entity and enforcement points |
| BL-11.5 | Secure API configuration (CORS allow-list, rate limiting, secrets via env only, security headers) | — | 📝 | `BE/main.py`, `BE/core/config.py` | Config tests | Implement |
| BL-11.6 | Input validation and consistent error handling (no stack traces/credentials leaked) | BL-1.4 | 🟡 (sync errors generic) | `BE/api/` | Fuzz/negative tests | Extend to all routes |
| BL-11.7 | Audit history and safe logging (no personal data/audio in logs) | BL-11.1 | 🟡 (agent history ✅) | `BE/core/logging.py` | Log-scrub tests | Implement |
| BL-11.8 | End-to-end test suite (Playwright) | BL-2.2 | 📝 | `tests/e2e/` | The suite | Setup and specs |
| BL-11.9 | Database migration tests (upgrade/downgrade, fresh and populated) | BL-1.5 | 🟡 (head check only) | `backend/tests/` | The tests | Implement |
| BL-11.10 | Shared-schema contract tests (FE types ↔ BE schemas) after freeze | MV-1.2 | 📝 | `shared/`, tests | Contract tests | Implement |
| BL-11.11 | Security tests (authz bypass, injection, mass assignment, approval bypass) | BL-11.2 | 🟡 (mass-assignment test ✅) | `backend/tests/` | The tests | Extend |
| BL-11.12 | Evaluation reports generator (ID, triage, RAG, WER, agent, sync) | BL-3.14, BL-5.12, BL-5.13, BL-4.6 | 📝 | `scripts/`, `docs/` | Report tests | Aggregate real results (inputs need MV items) |
| BL-11.13 | Known-issue register | — | 📝 | `docs/KNOWN-ISSUES.md` | n/a | Create and maintain |
| BL-11.14 | Release readiness report | all | 📝 | `docs/` | n/a | Compile |
| BL-11.15 | Data retention and privacy review document | MV-11.3 | 📝 | `docs/` | n/a | Draft for human review |
| BL-11.16 | Mock OTP provider behind an auth-provider interface, clearly labelled and replaceable; household/role authorisation boundaries; no real SMS, no charges, no production-auth claim | MV-11.1 | 📝 | `BE/app/core/`, `api/` | Provider-swap and role tests | Provisionally authorised (ADR-020) |
| BL-11.17 | Deployment configuration documentation: keep local and deployment config separate; document HTTPS, CORS, DB hosting and environment requirements (hosting deferred) | MV-12.6 | 📝 | `docs/`, `.env.example` | n/a | Docs only until a host is chosen (ADR-021) |
| BL-11.18 | Git workflow: local feature branches, commits after completed tasks, main preserved, no push without explicit approval, no force-push or history rewrite | — | 📝 | repo | n/a | Not yet applied: nothing has been committed |

## Phase 12 — Final Demonstration and Delivery

| ID | Feature | Depends on | Status | Files / modules | Automated tests | Remaining work |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| BL-12.1 | Demo seed data (demonstration household, animals, vets, reminders) all labelled fictional/`SIMULATED` | BL-3.1 | 🟡 (`seed_vets` ✅) | `BE/services/seed_demo.py` | Idempotent seeding tests | Extend seeds |
| BL-12.2 | Demo script covering the full journey and fallbacks | all | 📝 | `docs/DEMO-SCRIPT.md` | n/a | Write after features exist |
| BL-12.3 | Reproducible install and one-command demo start | BL-1.6 | 📝 | `scripts/`, `README.md` | Clean-checkout smoke test | Implement |
| BL-12.4 | Final technical documentation set | all | 📝 | `docs/` | n/a | Compile |
| BL-12.5 | Repository cleanup (remove dead files, verify `.gitignore`, no secrets) | — | 📝 | repo | Secret-scan in CI | Perform last |
| BL-12.6 | Final release checklist | BL-11.14 | 📝 | `docs/` | n/a | Write |
| BL-12.7 | Known limitations and future roadmap document | BL-11.13 | 📝 | `docs/` | n/a | Write |
| BL-12.8 | Demo reset tool (restore demo state between runs) | BL-12.1 | 📝 | `scripts/` | Reset-idempotency test | Implement |

---

## Summary

| Phase | Tasks | Already ✅/🟡 | Notes |
| :-: | :-: | :--- | :--- |
| 1 | 8 | **Code complete 2026-12-08** (7 ✅, 1 🟡: CI not yet run on GitHub) | Remaining manual: MV-1.1 confirmation, MV-1.2, MV-1.3. |
| 2 | 11 | Engine ✅; BL-2.5 superseded and replaced by BL-2.11 (🟡: no resolution UX) | BL-2.1–2.3 unblock demos. |
| 3 | 14 | Data layer only | Needs MV-3.x for the real model. |
| 4 | 9 | None | Provider choice (MV-4.1) first. |
| 5 | 15 | Storage columns only | Rules/corpus need expert review. |
| 6 | 11 | State machine, approval gate, API ✅ | BL-6.3 state redesign is critical-path for vet fallback. |
| 7 | 15 | `Vet` model/seed only | Needs live PostGIS (MV-1.1). |
| 8 | 11 | Agent gate only | Needs identity (BL-11.1). |
| 9 | 9 | Queue recovery ✅ | Depends on 2, 3, 11. |
| 10 | 13 | Shell ✅ | Can proceed with mocks. |
| 11 | 18 | Unit tests ✅ | Authentication is the largest gap. |
| 12 | 8 | `seed_vets` | Last. |
| **Total** | **141** | | |

**Suggested first batch (no manual prerequisite):** BL-1.1, BL-1.2, BL-1.3, BL-2.1, BL-2.2, BL-2.3, BL-3.1, BL-3.2, BL-3.3, BL-6.3, BL-6.7, BL-10.1.

## Owner decisions of 2026-12-08 (provisional implementation authorisation)

New or changed items: BL-2.5 (superseded), BL-2.11, BL-4.9, BL-5.14, BL-5.15, BL-7.14, BL-7.15, BL-8.11, BL-11.16, BL-11.17, BL-11.18. These items are authorised for implementation but not formally approved by the whole team (MV-1.2). "Not sure" on an urgent warning sign already counts as urgent in the triage rules (decision 9); its vet review stays pending (MV-5.1). Task counts above: 132 + 9 new = 141 (BL-2.5 stays counted).
