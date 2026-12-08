# PashuMitra — Master Product Roadmap and 12-Phase Development Blueprint

> **Project:** PashuMitra — TECH4BHARAT 2026, Problem 6.2 (Livestock Income Protection Assistant)
> **Status:** Primary planning reference for all further development. Audited against the repository on `2026-12-08`.
> **Companion documents:** [`CLAUDE-IMPLEMENTATION-BACKLOG.md`](./CLAUDE-IMPLEMENTATION-BACKLOG.md) · [`MANUAL-VERIFICATION-REGISTER.md`](./MANUAL-VERIFICATION-REGISTER.md)
> **Supersedes:** [`00-roadmap.md`](./00-roadmap.md) (earlier draft, kept as history; its CB-/MV- IDs are replaced by the `BL-` / `MV-` IDs here). Person A/B/C ownership in older documents is historical; work is now organized by phase.

---

## 1. Read This First (rules for every contributor and coding agent)

1. Read [`log.txt`](../log.txt) completely before changing anything. It records the Python environment and every past task.
2. **Python environment:** use the virtual environment at `./pashumitra/` (Python **3.11.15**, created from `/Users/apple/.local/bin/python3.11`). Activate with `source ./pashumitra/bin/activate`, or call tools directly, e.g. `./pashumitra/bin/pytest`, `./pashumitra/bin/alembic`, `./pashumitra/bin/pip`. Never create another environment or install into the system Python. The venv is gitignored.
3. Inspect the actual code before assuming a feature exists. Documentation that says "planned" or "implemented" is not proof.
4. Reuse existing implementations; do not rebuild them. Do not silently change existing architecture decisions (ADR-001 to ADR-021 in `docs/decisions/architecture-decisions.md`); record proposed changes and reasoning there.
5. Never mark a feature complete unless it exists in the repo **and** is verified. Manual items are never closed by automated tests alone.
6. Append a dated entry to `log.txt` after every task.

### Status vocabulary used in all three roadmap documents

| Marker | Meaning |
| :--- | :--- |
| ✅ **Implemented** | Code exists and is covered by passing automated tests or a successful build. |
| 🟡 **Partial** | Some of it exists; incomplete, not integrated with the UI, or only tested in isolation. |
| 🧪 **Simulated** | Deliberately fake, clearly labelled `SIMULATED`. Never presented as real. |
| 📝 **Planned** | Not in the repository. Schema drafts and documentation do not count as implemented. |
| 🔍 **Unverified** | Cannot be confirmed without a human, real device, live service or domain expert (see the Manual Verification Register). |

---

## 2. Product Context (from the project idea document, 31 Oct 2026)

- **Problem:** Households that depend on cattle, buffaloes, goats or poultry lose income when an animal falls sick or misses a vaccination. Vet access is limited, animals are usually untagged, and each animal's history exists only in the family's memory. Women often handle daily care.
- **Organizer boundaries:** Diagnosis and treatment stay with a veterinarian. Urgent cases must reach one quickly. The problem is tagged *Agentic AI*, so the system must act for the family over many steps.
- **Users:** household (primary); paravet / village health worker (assisted user and sync bridge); veterinarian; dairy cooperative (likely payer); livestock insurer (possible payer); JanAI Café (assisted path); feed/medicine suppliers (later). Users speak local languages, often have limited literacy, use entry-level Android phones and have intermittent connectivity.
- **Solution:** voice-first, offline-first assistant in three steps — **KNOW** (identify each animal from a muzzle/face photo and build its record), **WATCH** (vaccination/breeding reminders and safe spoken triage), **ACT** (find nearest vet/paravet, send a case summary, draft an insurance claim; the family approves every submission). The agent keeps per-case memory, recovers from failures such as a vet not responding, and asks approval for anything involving money, legal commitment or personal data.
- **MVP scope for the finale:** one species group, **one language**, one end-to-end story from registering an animal to getting a sick one to a vet. Integrations (vet contact, insurer, SMS/WhatsApp) are **simulated and labelled**. Outbreak map is "basic". Later: more species/languages, travel-time routing, live integrations, full analytics, background sync over SMS.
- **Finale:** 27 December 2026 (the submission deadline was "not yet announced" in the plan). As of this audit (8 Dec) about 19 days remain.
- **Offline-first principles:** (1) records, schedule and photos live on the phone and every action is queued; (2) the animal-ID model and rule-based emergency checklist run on-device; (3) free-form RAG answers and speech recognition may need a connection — offline the app says so and saves the question; (4) urgent escalation must work on a weak network; (5) the paravet phone is a sync bridge.
- **AI components and the metric each must report:** animal ID (top-1 accuracy, false-accept rate on unknown animals); triage (recall on urgent cases, vet-reviewed); guideline Q&A (cited-and-matching share, refusal rate on out-of-scope); speech (word error rate on real field recordings); agent (task completion on scripted scenarios, approvals never skipped).

- **Regional scope (ADR-014, decided 2026-12-08):** Bengaluru and nearby Karnataka districts (Bengaluru Urban/Rural, Ramanagara, Kolar, Chikkaballapura, Tumakuru, Mandya); **Kannada** primary with English fallback; **dairy cattle** as the MVP species group. All Kannada speech support, ear-tag format, vaccination schedules and cooperative contacts are unverified until the matching manual items are done.

---

## 3. Cross-Phase Product Requirements

1. **Offline-first:** essential records and workflows work offline; never promise offline for network-only services; say clearly when an action is queued.
2. **Farmer-friendly:** mobile-first, simple language, local language, voice, clear feedback, accessible controls, minimal jargon.
3. **Continuity:** reuse the same animal and case identity everywhere; avoid duplicate animal/case records.
4. **Agent safety:** auditable, predictable, approval-aware. Never diagnose, prescribe, or run a sensitive action unapproved.
5. **Privacy:** explicit consent for location, personal information and external submissions; household data is isolated from other households.
6. **Honest integrations:** always distinguish real, simulated, mocked and planned integrations. A simulated SMS, vet reply or insurance submission is never presented as real.

---

## 4. Current Actual Status (verified 2026-12-08)

**Verification run for this audit (read-only):** `pytest` → 27 passed · `alembic heads` → `20261207_0004` · `vitest run` → 3 files, 29 tests passed (at audit time; now **6 files, 52 frontend tests** and **32 passed + 4 skipped (live-Postgres) backend tests** after the 2026-12-08 work). Docker was not running, so **nothing has been verified against live PostgreSQL/PostGIS** (🔍). Repository: one commit (`68f416f`) on `main`; this roadmap work is uncommitted.

| # | Phase | Status | Summary |
| :-: | :--- | :--- | :--- |
| 1 | Foundation & architecture | 🟡 Code complete and DB-verified; 2 manual items + CI run pending | All code tasks done 2026-12-08 (icons, CI workflow, ruff/mypy, API conventions + error envelope, live-Postgres test suite, setup/check scripts). Live PostGIS verified 2026-12-08 (MV-1.1 executed, awaiting owner confirmation). Open: decision sign-off/schema freeze (MV-1.2), real-phone install (MV-1.3). GitHub CI has never executed. |
| 2 | Offline storage & sync | 🟡 Partial | Dexie storage, queue, sync client and `/sync/batch` implemented and tested. **Since 2026-12-08:** the app now auto-syncs (start, reconnect, new work, backoff retry) and shows a sync status badge; no screen creates records yet, no auth. **Phase 2 pass (2026-12-08):** ~~last-write-wins conflicts~~ (rejected; replaced 2026-12-09 by version-based conflicts, ADR-015), action registry, vet pull, dead-letter UI, foreground sync, Dexie v2 + upgrade test. Open: animals/cases pull (auth), real Background Sync, photo sync, MV-2.1/2.2. |
| 3 | Animal ID & records | 🟡 Partial (data layer only) | `Animal` model/table/repository and `animal.upsert` sync exist. No registration UI, photos, identification, vaccination/breeding tables, or household table. |
| 4 | Voice & multilingual | 📝 Planned | Nothing implemented. |
| 5 | Vet intelligence, triage, RAG, reminders | 📝 Planned | Nothing implemented (the agent's keyword refusal belongs to Phase 6). |
| 6 | Agent orchestration | 🟡 Partial | Deterministic state machine, persistence, approval gate, retries, API (SQLite-tested). Planning is driven by caller-supplied flags; no action execution; no integrations. |
| 7 | Vet discovery & coordination | 🟡 Partial (data only) | `Vet` model with PostGIS point + simulated seed script. No nearest-vet query, API, map, summary, dispatch or fallback. |
| 8 | Family approval & insurance | 🟡 Partial (backend gate only) | Action-specific approval gate exists in the agent API. No approver identity, approval UI, claim model or draft. |
| 9 | Offline & assisted community workflows | 📝 Planned | Only generic offline queue exists. No paravet mode, household isolation, cooperative view or map. |
| 10 | User experience | 🟡 Partial | App shell, header, bottom nav, home, connectivity badge. KNOW/WATCH/ACT pages are placeholders ("Coming Soon"). |
| 11 | Integration, security & testing | 🟡 Partial | Unit tests only. No auth, authorization, E2E, security or evaluation work. |
| 12 | Final demonstration | 📝 Planned | No demo data, script or setup guide beyond the README. |

---

## 4a. Owner Decisions of 2026-12-08 (provisional)

The project owner gave **provisional implementation authorisation**, not formal team approval (MV-1.2). Details are in ADR-008–021.

**Accepted:** provider-independent speech adapter, browser recognition first, text fallback (ADR-017); retrieval from authoritative sources plus a configurable hosted-model adapter with citations (ADR-018); household owner/admin approval (ADR-019); phone OTP for production with a labelled mock for development (ADR-020); MVP scope Bengaluru and nearby districts, Kannada and English, dairy cattle (ADR-014); urgent vet coordination with safeguards (ADR-016); "not sure" on an urgent warning sign counts as urgent; git, dependency, hosting, SMS and vet-directory rules (ADR-021).

**Rejected:** last-write-wins (ADR-015). It is replaced by version-based optimistic concurrency. The Phase 2 conflict code was replaced on 2026-12-09 (BL-2.11); resolution UX is still undecided.

**Still pending or unresolved:** formal team approval and the shared-schema freeze (ADR-012, MV-1.2); model provider and budget (MV-5.6); approval of each source document (MV-5.7); real vet directory sourcing (MV-7.5); exact pilot districts (MV-12.5); hosting provider (MV-12.6); conflict-resolution UX; shared-phone and OTP recovery flows; all manual items listed in the register.

**Claims not allowed yet:** reliable Kannada recognition, production authentication, real SMS, real vet contacts, verified veterinary content.

## 5. The 12 Phases

Every phase lists: purpose, scope, deliverables, completion criteria, **what exists today**, dependencies and key gaps. Task-level detail is in the backlog (`BL-<phase>.<n>`) and manual register (`MV-<phase>.<n>`).

### Phase 1 — Project Foundation and Application Architecture — 🟡 Code complete and DB-verified; MV-1.2 and MV-1.3 pending

**Purpose:** Establish the technical foundation of the complete application.

**Scope:** repository and environment; React + Vite + TypeScript PWA (installable, responsive, mobile-first); main navigation and KNOW/WATCH/ACT sections; Python + FastAPI backend; PostgreSQL + PostGIS; shared data models and API conventions; environment configuration; dev/test infrastructure; documentation and ADRs.

**Deliverables:** working frontend shell; backend foundation; database configuration and migrations; documented architecture; consistent structure; development instructions.

**Completion criteria:** frontend and backend run independently, the app builds, and the architecture is documented.

**Exists today**
- ✅ Python 3.11.15 venv, `.gitignore`, README, repo structure doc, system architecture doc, ADR-001 to ADR-021 (ADR-008 to ADR-011 still labelled "Proposed" although implemented).
- ✅ React 19 + Vite + TypeScript PWA shell with `vite-plugin-pwa` manifest and Workbox service worker; header, bottom nav (KNOW/WATCH/ACT), home page, connectivity badge. `npm run build` and `oxlint` pass.
- ✅ FastAPI app with `/health` and `/health/db`; settings via `pydantic-settings`; SQLAlchemy 2 models; Alembic migrations 0001–0004.
- ✅ PostGIS Docker Compose, migrations and `seed_vets` run on live PostgreSQL/PostGIS 16-3.4 (2026-12-08).
- 🟡 Shared schemas in `docs/06` remain **DRAFT** (ADR-012 not frozen) 🔍.
- ✅ **Added 2026-12-08:** PWA icons and a full manifest (192/512/maskable + Apple icon; tested); backend `ruff` + `mypy` (clean); API conventions doc and a consistent JSON error envelope (`docs/15-api-conventions.md`, 5 tests); `scripts/setup.sh` and `scripts/check.sh`; both apps verified running independently (backend `/health` 200, `/health/db` 503 without a database, frontend proxy to backend works).
- ✅ **Live PostgreSQL/PostGIS verified (2026-12-08):** migrations 0001–0004 apply; vet seed idempotent; `/health/db` 200; live suite 4/4 passes (3 runs); concurrent duplicate sync gives exactly one `accepted` and one `duplicate`.
- 🟡 **Written but never executed:** GitHub Actions CI (`.github/workflows/ci.yml`).
- 🔍 **Still manual:** MV-1.1 owner confirmation, MV-1.2 (ADR sign-off, schema freeze), MV-1.3 (install on a real phone).
- ⚠️ **Known issue:** `npm audit` reports 4 moderate advisories in build-time dev dependencies (`glob`/`minimatch` via `vite-plugin-pwa` → `workbox-build`); 0 in production dependencies.

**Dependencies:** none (root phase). **Blocks:** everything.

### Phase 2 — Offline-First Storage and Synchronization — 🟡 Partial

**Purpose:** Farmers keep using essential features with poor or no connectivity.

**Scope:** IndexedDB; animal/case/vet repositories; persistent offline queue and lifecycle; frontend-to-backend sync; batch API; server idempotency; duplicate protection; retryable vs permanent failures; crash recovery; partial sync; connectivity awareness; safe sync after reconnection.

**Completion criteria:** queued actions survive app close and network loss; a successfully processed action never executes twice.

**Exists today**
- ✅ Dexie database (`animals`, `cases`, `vets`, `sync_queue`) and repositories — 7 tests.
- ✅ Persistent queue: UUID idempotency keys, status lifecycle (`pending/syncing/completed/failed/failed_validation`/dead-letter), retry counters, crash recovery of stuck `syncing` items, stale-attempt guard — 12 tests.
- ✅ Sync client: batch POST to `/api/v1/sync/batch`, per-item reconciliation, never marks unconfirmed items completed, partial-success handling — 10 tests.
- ✅ Backend sync endpoint: idempotency records with request hash, `IDEMPOTENCY_CONFLICT`, savepoint atomicity, whitelisted fields; supports **only** `animal.upsert` and `case.upsert` — 17 tests (SQLite).
- 🟡 Concurrent-duplicate behaviour on real PostgreSQL 🔍.
- ✅ **Added 2026-12-08:** API client and base-URL config (`frontend/src/config.ts`, `services/apiClient.ts`, Vite proxy); sync coordinator that runs `runSync` on app start, on the browser `online` event, when new items are queued, and on a capped exponential backoff after failures, never concurrently; header sync status badge with plain-language states and "Send now" (BL-2.1, 2.2, 2.3). 19 new frontend tests; checked in a desktop browser only 🔍.
- ✅ **Added 2026-12-08 (Phase 2 pass):** last-write-wins conflict policy with a `superseded` result (migration 0005; **removed 2026-12-09**, replaced by version-based conflicts, migration 0009); action-handler registry; vet directory pull into Dexie (`GET /api/v1/sync/vets`); dead-letter Retry/Discard panel and 7-day cleanup of completed items; sync on return to foreground; Dexie v2 (`meta` store) with an upgrade test. 14 new tests (5 backend, 9 frontend), 1 new live test (live PostGIS suite: 5 passing) and a live API-through-proxy check. Details: `docs/16-sync-conflicts-and-pull.md`.
- 📝 **Remaining gaps:** no screen yet creates records, so nothing is queued by real users; animals/cases pull (needs auth and household isolation, BL-11.2); true Background Sync (BL-2.7); photo/blob sync (BL-2.9, with Phase 3); no other action types yet (vaccination, reminders, questions, approvals); conflict UI (BL-9.6); real-phone verification (MV-2.2) and owner sign-off on the conflict policy (MV-2.1).

**Dependencies:** Phase 1. **Blocks:** 3, 4 (saved questions), 5 (reminders), 9.

### Phase 3 — Animal Identification and Digital Animal Records — 🟡 Partial (data layer only)

**Purpose:** Give every animal a reliable digital identity and individual record.

**Scope:** registration (species, characteristics, name/local ID, photographs, government tag, household); image-based identification (muzzle/face capture, model integration, enrolment and reference images, matching, confidence, thresholds, manual confirmation, unknown-animal handling, tag-ID fallback); digital profile (photos, vaccination history, breeding history, health/case history, record updates and history); safety (never silently assign an uncertain identity; handle duplicates/unknowns).

**Completion criteria:** a farmer can register an animal, identify it, confirm uncertain results and retrieve its record.

**Exists today**
- ✅ `Animal` backend model/migration and IndexedDB repository with `species`, `name_or_label`, `gov_tag_id`, `household_id`; `animal.upsert` sync.
- ✅ **Added 2026-12-08 (Phase 3 pass):** KNOW screen with animal registration (cattle/buffalo, name, ear tag) and a live list, saved offline and queued for sync; duplicate-tag detection on phone and server; identification decision logic (match / confirm / unknown / unavailable) with cosine matching on mock vectors, placeholder thresholds. 14 new frontend tests and 1 backend test.
- 📝 **Gaps:** no individual profile screen; no photo capture/storage; no real model or embeddings; no confirmation/unknown-animal screens; no vaccination or breeding records; no record history; no `Household` table (`household_id` is a local random UUID per phone, so two phones of one family are different households until auth, BL-11.2); no evaluation harness. Older gaps: no `Household` table (`household_id` is a bare UUID); no photo capture/storage; no model, embeddings or matching; no confidence/threshold logic; no confirmation or unknown-animal flow; no vaccination or breeding tables; no record history/versioning; no duplicate-tag detection; no evaluation harness. Fields `id_method`, `id_confidence`, `needs_user_confirmation`, `muzzle_embedding_ref` appear only in the draft schema.

**Dependencies:** Phases 1–2; model and data from MV-3.x. **Blocks:** 5 (reminders need records), 6, 7 (history attachment), 8.

### Phase 4 — Voice and Multilingual Farmer Interaction — 📝 Planned

**Purpose:** Accessible to farmers who prefer speaking to typing.

**Scope:** speech-to-text; text-to-speech; local-language support; voice questions and spoken responses; language selection; voice UI; recognition-failure handling; audio permissions; microphone/speaker feedback; accessible interaction; connectivity-aware processing; offline fallback and saved questions.

**Completion criteria:** a farmer asks a supported question by voice and gets an understandable answer in the selected language, with clear feedback when voice services are unavailable.

**Exists today:** ADR-005 only states "use an existing STT service". **Added 2026-12-08 (Phase 4 pass, 🟡 Partial):** language setting (default Kannada, English option); i18n string table with English fallback and an **unreviewed** Kannada draft; browser speech-to-text and text-to-speech adapters with structured errors (tested with mocks only); mic button on the KNOW name field; word-error-rate utility. 15 new tests. **Not done:** any spoken answer (needs Phase 5), saved-question queue (BL-4.5), backend STT proxy (BL-4.7, only if cloud STT is chosen), tap-based fallback (BL-4.8), real-device and Kannada accuracy checks (MV-4.1–4.3), provider decision (MV-4.1). **MVP constraint:** one language.

**Dependencies:** Phase 2 (saved questions), Phase 5 (answers), MV-4.x (language/provider). 

### Phase 5 — Veterinary Intelligence, Triage, RAG and Reminders — 📝 Planned

**Purpose:** Reliable livestock-care guidance and recognition of situations needing a vet.

**Scope:** (A) emergency triage — structured checklist, observation collection, warning signs, urgency classification, escalation rules, "contact a vet" instructions, incomplete-information handling; (B) knowledge assistant — knowledge base, ingestion, RAG, grounded answers, citations, unsupported-question detection, refusals, uncertainty; (C) reminders — vaccination schedules, breeding reminders, notifications, status/history, offline availability.

**Safety:** never diagnose; never prescribe or give dosage; escalate urgent signs; never invent veterinary information; cite sources; refuse unsupported or unsafe requests.

**Completion criteria:** collects observations, flags urgent signs, gives grounded informational guidance and reminds about preventive care without replacing veterinarians.

**Added 2026-12-08 (Phase 5 pass, 🟡 Partial):** offline warning-sign checklist on the WATCH tab (10 questions, English and Kannada) with deterministic urgency (urgent / see a vet soon / keep watching / incomplete), saved as a case with triage metadata and synced; unsafe-question guard on the backend. 28 new tests. Rules are an **unreviewed draft** (MV-5.1). **Not started:** knowledge base and RAG answers (needs MV-5.2 corpus), reminders (needs MV-5.3 vet-validated intervals — I did not invent any), backend triage mirror, safety/RAG evaluation suites.

**Earlier note — exists:** `Case.triage_metadata` (JSON) and `Case.farmer_observations` columns exist as storage only. **Medical rules require veterinary review (MV-5.1) before they are treated as correct.**

**Dependencies:** Phase 3 (records), Phase 4 (voice input), MV-5.x (rules, corpus). **Blocks:** 6 (real triage input).

### Phase 6 — Intelligent Agent Orchestration — 🟡 Partial

**Purpose:** Manage a farmer's request from beginning to resolution across capabilities.

**Lifecycle:** UNDERSTAND → PLAN → ACT → CHECK → CONTINUE / WAIT / ESCALATE.

**Scope:** deterministic state machine; run management; persistent case context; animal/case history retrieval; structured objectives; planning; execution; action history; approvals and status; waiting on external responses; retries; duplicate prevention; failure handling; escalation; resumption after interruption; integration with identification, triage/RAG, reminders and vet coordination.

**Agent safety:** never diagnose/prescribe; never run an unapproved sensitive action; money, legal commitments and personal-data submissions need explicit approval; approval applies only to the specific action; auditable history; never claim simulated actions are real.

**Completion criteria:** manages a structured request across multiple capabilities, preserves context, handles failures and stops for approval.

**Exists today (verified in code and 10 agent tests)**
- ✅ `AgentState` machine with validated transitions and terminal states (`COMPLETED`, `ESCALATED`, `FAILED`).
- ✅ `agent_runs` table (migration 0004), append-only `action_history`, `executed_action_ids`, `retry_count/limit`.
- ✅ Action-specific approval gate (`approved_action_id` must equal the planned `action_id`); rejection → `FAILED` with no execution; duplicate-execution and invalid-transition errors.
- ✅ Retry preserving `action_id`; retry limit → `ESCALATED`.
- ✅ API: `POST /api/v1/agent/runs`, `GET /runs/{id}`, `POST /runs/{id}/approval`, `POST /runs/{id}/outcome`.
- ✅ **Phase 6 pass 2026-12-08:** whole-word safety guard; urgency derived from the case's triage result; urgent runs wait for a vet and try the next vet on decline/no answer before handing back to the farmer (ADR-016); one unfinished run per case enforced in the database (migration 0006); live-PostGIS tests. 21 agent tests. Still **simulated**: no real vet is contacted.
- 🟡 (superseded by the line above for the guard) Safety refusal was **substring keyword matching** (`diagnose`, `prescription`, `medicine_dosage`…): can false-positive ("undiagnosed") and misses paraphrases and plain "dosage".
- 🟡 Planning is driven by booleans the **caller** supplies (`urgent_warning_signs`, `involves_money`…); the agent does not derive them from the case or triage output.
- 🟡 Tests ran on SQLite only 🔍.
- 📝 **Gaps:** no action executors (the `/outcome` endpoint is told the result by the caller; nothing runs an action); no history retrieval or case memory across runs; no resume-after-interruption or timeouts; no adapters to Phases 3, 5, 7; **design issue:** `ESCALATED` is terminal, but the vet "awaiting response → retry next vet" loop needs a non-terminal waiting state, so the state model must be revised (BL-6.3, to be recorded as an ADR change); no approver identity; no UI; no authentication; no protection against starting duplicate runs for one case.

**Dependencies:** Phase 2; consumes Phases 3, 5, 7, 8. 

### Phase 7 — Veterinary Discovery and Care Coordination — 🟡 Partial (data only)

**Purpose:** Help farmers find vet assistance and coordinate visits.

**Scope:** vet/paravet directory; registration and profiles; locations; PostGIS queries; nearest-vet discovery; distance-ranked results; map; contact info; availability; case summary generation; animal history attachment **with consent**; location sharing **with explicit permission**; simulated SMS/contact; response tracking; no-response handling; retry and next-vet fallback; coordination history; paravet-assisted coordination.

**Completion criteria:** a farmer locates suitable assistance, reviews a case summary and starts a clearly labelled simulated (or real, if integrated) coordination flow.

**Exists today:** ✅ `Vet` model (`role`, `contact_phone`, PostGIS `Geography(POINT)`, `is_available`, `is_simulated`) and migration; ✅ idempotent fictional vet seeder (SQLite-tested; live PostGIS run 🔍); `Case.assigned_vet_id`. 
✅ **Added 2026-12-08 (Phase 7 pass, 🟡 Partial):** nearest-vet API on PostGIS (ranked, filtered, validated, tested live); 9 fictional vets across the ADR-014 districts; ACT screen with explicit location consent, distance-ranked list, tap-to-call and a SIMULATED label, with an offline Haversine fallback. 21 new tests.
📝 **Remaining gaps:** no map; no profile/registration; no case-summary generator (needs consent model, BL-7.4); no contact-request/response records or real/simulated SMS (BL-7.5/7.6); no timeout fallback (BL-7.7); no coordination history; no consent record for sharing history; the agent does not yet use this search. Earlier gaps (kept for history): the distance query and API did not exist; no map; no profile/registration; no summary generator; no contact-request or response records; no no-response timeout/fallback loop; no consent capture; no coordination history.

**Dependencies:** Phases 3 (history), 5 (urgency), 6 (agent), MV-1.1 (live PostGIS).

### Phase 8 — Family Approval and Insurance Assistance — 🟡 Partial (backend gate only)

**Purpose:** Family control over sensitive decisions and help preparing insurance paperwork.

**Scope:** approval dashboard, pending list, action details and case context, approve/reject, approval identity and timestamp, action-specific authorization, history, reconfirmation when an action changes; insurance information collection, eligibility info where supported, claim draft, animal history attachment, document checklist, review, draft export or simulated submission, status tracking.

**Safety:** no submission, financial commitment, legal commitment or personal-data submission without explicit approval; clearly separate drafts from submitted claims.

**Exists today:** ✅ agent-level gate and API (`/approval`) with action-id binding and rejection handling; `Case.family_approval_status` column.
✅ **Added 2026-12-08 (Phase 8 pass, 🟡 Partial):** append-only approvals table with action hash, approver name and timestamp; re-approval required if the action or claim changes; claim drafts built from case and animal with a missing-fields list; simulated submission only after approval, clearly labelled; family approvals panel on the ACT screen (verified live in the browser). 24 new tests (one on PostGIS).
📝 **Remaining gaps:** approver identity is typed, unverified text (needs sign-in, Phase 11, and the family definition MV-8.1); no claim screens, document checklist/attachments or PDF/JSON export; claim fields are not a real insurer's form (MV-8.2); no history view in the app; approvals work online only; no component tests. Earlier gaps (kept for history): approval carried no identity; no approvals table; no claim models.

**Dependencies:** Phase 6, Phase 3 (history), Phase 11 (identity), MV-8.x (family definition, insurer fields).

### Phase 9 — Complete Offline and Assisted Community Workflows — 📝 Planned

**Purpose:** Useful in rural environments with unreliable internet; appropriate paravet assistance.

**Scope:** offline registration, profile access, vaccination schedule, case creation and emergency checklist; local records and photographs; pending actions; restart recovery; conflict handling; background sync where supported and safe; paravet-assisted sync across households; consent and household isolation; clear offline/sync status; network-failure recovery. (MVP also: basic outbreak map and cooperative dashboard.)

**Completion criteria:** essential workflows work without internet and queued actions sync safely on reconnection.

**Exists today:** only the generic offline foundation of Phase 2 (🟡). 📝 Everything else.

**Dependencies:** Phases 2, 3, 5, 7, 10, 11.

### Phase 10 — Complete User Experience and Application Interface — 🟡 Partial

**Purpose:** Cohesive, easy-to-use farmer application.

**Scope:** KNOW (registration, identification, profile, history, records); WATCH (voice assistant, guidance, triage, vaccination/breeding reminders, knowledge assistant); ACT (agent workflow, case management, vet discovery, coordination, approval, insurance); shared (dashboard, navigation, notifications, language settings, offline status, loading/error/confirmation states, accessibility, responsive layout, design system).

**Exists today:** ✅ shell, header, bottom navigation, connectivity badge, home page with "Coming Soon" stage cards; `PlaceholderPage` for all three sections; basic CSS. 📝 Everything functional: no forms, lists, detail views, notifications, settings, i18n, design tokens, loading/error patterns, accessibility work.

**Dependencies:** consumes every other phase; can start with mocks.

### Phase 11 — Integration, Security and Comprehensive Testing — 🟡 Partial

**Purpose:** Validate the whole product and make it safe.

**Scope:** integration of every module; security (authentication, household authorization, roles, consent, sensitive-data protection, secure API, validation, error handling, audit, safe logging, retention/privacy review); evaluation (ID top-1 and false-accept; triage urgent recall; RAG citation correctness; refusal; WER; agent completion; approval-bypass prevention; sync reliability; offline recovery; performance/usability); testing (unit, API, integration, E2E, migration, security, failure/recovery, real-device, manual acceptance).

**Deliverables:** integration suite, security review, evaluation reports, known-issue register, release-readiness report.

**Exists today:** ✅ 27 backend + 29 frontend unit/API tests; `docs/12` sync reliability review. 
📝 **Gaps:** no authentication, no users, no household authorization (any caller can upsert any `animal_id`/`case_id` and drive any agent run); no CORS/rate-limit/secrets review; no E2E; no live-PostgreSQL test profile; no migration-upgrade tests; no evaluation harnesses; no known-issue register.

### Phase 12 — Final Demonstration and Delivery — 📝 Planned

**Scope:** final configuration; demonstration household and sample animals; demos of identification, voice, vet guidance, emergency escalation, agent workflow, vet discovery/coordination, family approval, insurance draft, offline/reconnect and vet no-response fallback; final documentation; install instructions; demo script; presentation; repository cleanup; release checklist.

**Deliverables:** working demo app, reproducible setup, demo data, script, final presentation and technical docs, known limitations and future roadmap.

**Completion criteria:** the full journey — registration → care guidance → vet coordination → family approval → offline sync — can be demonstrated.

**Exists today:** README setup commands only. All demo material 📝.

---

## 6. Dependency Map and Execution Order

Use the phases in numeric order **for completion**, but start independent work early:

```text
1 Foundation ──▶ 2 Offline/Sync ──▶ 3 Animal records ──▶ 5 Reminders ─┐
      │               │                    │                         │
      │               └──▶ 4 Voice (saved questions)                 ▼
      │                                    └──▶ 6 Agent ──▶ 7 Vet coordination ──▶ 8 Approval & claims
      └──▶ 10 UX (start with mocks)                 ▲                      │
      └──▶ 11 Auth/CI/tests (start early)           └──── 5 Triage/RAG ────┘
                         9 Community workflows ◀── 2,3,7,11      12 Demo ◀── all
```

Practical start-now candidates (no manual prerequisite): BL-1.1 icons, BL-1.2 CI, BL-1.3 lint, BL-2.1–2.3 API client/sync wiring/status UI, BL-3.1–3.3 household and animal UI, BL-6.3 state-model redesign proposal, BL-6.7 safety hardening, BL-11.1 authentication design, BL-10.1 design tokens.

Rule: where a real external service or model is unavailable, build a clearly labelled adapter or simulation behind a typed interface and record it as 🧪 Simulated or mock, never as real.

---

## 7. Important Risks

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| 19 days to the 27 Dec finale; large unstarted scope (Phases 3–5, 7–9) | Incomplete demo | Cut to the single MVP story; use simulated integrations; mock models behind interfaces first. |
| Live PostgreSQL/PostGIS never exercised | Hidden migration, geography or concurrency failures | Do MV-1.1 first; add a Postgres test profile (BL-1.5). |
| Animal-ID model needs real consented photos and training | Phase 3 identification cannot be genuine | Start data collection now (MV-3.1); keep mock matcher and manual tag fallback; report honest accuracy. |
| Medical rules and corpus need veterinary validation | Unsafe or wrong guidance | Mark all rules "unreviewed" until MV-5.1/5.2; never present as expert-approved. |
| Agent safety guard is keyword-only; planning flags are caller-supplied | Safety bypass or false refusals | BL-6.1, BL-6.7, bypass tests, human review MV-6.1. |
| `ESCALATED` is terminal but vet retry needs waiting | Vet no-response demo cannot work as designed | Redesign states before Phase 7 (BL-6.3, ADR). |
| No authentication/household isolation | Privacy violation; cannot honestly demo "household data protected" | BL-11.1–11.3 before any real data or deployment. |
| Frontend and backend are not connected | "Offline sync" is not demonstrable | BL-2.1–2.3 early. |
| Shared schemas still draft (ADR-012) | Rework when teammates' modules arrive | MV-1.2 sign-off; contract tests (BL-11.10). |
| Speech recognition may need connectivity and a supported local language | Voice demo fails offline | One language; tap fallback; saved questions; MV-4.x field recordings. |
| Simulated integrations misread as real | Credibility and honesty | `SIMULATED` badges everywhere (BL-10.8), labels in payloads and history. |

---

## 8. Document Index

| Document | Purpose |
| :--- | :--- |
| `docs/MASTER-PRODUCT-ROADMAP.md` | This file — primary reference. |
| `docs/CLAUDE-IMPLEMENTATION-BACKLOG.md` | Code-implementable unfinished work. |
| `docs/MANUAL-VERIFICATION-REGISTER.md` | Human/device/domain/real-world verification items. |
| `docs/00-roadmap.md` | Earlier draft roadmap (history). |
| `docs/02`–`docs/06` | Structure, architecture, PWA shell, connectivity, shared schemas (draft). |
| `docs/07`–`docs/13` | Day 2 plan, local storage, queue, backend foundation, sync engine, sync review, agent state machine. |
| `docs/decisions/architecture-decisions.md` | ADR-001 to ADR-021. |
| `docs/team-handoff/*` | Original Person B / Person C module briefs and shared integration agreement (historical). |
| `log.txt` | Chronological project and environment log. |
