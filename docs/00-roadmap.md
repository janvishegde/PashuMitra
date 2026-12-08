# PashuMitra — Unified 12-Phase Roadmap (`docs/00-roadmap.md`)

> **SUPERSEDED (2026-12-08):** The primary roadmap is now [`MASTER-PRODUCT-ROADMAP.md`](./MASTER-PRODUCT-ROADMAP.md), with [`CLAUDE-IMPLEMENTATION-BACKLOG.md`](./CLAUDE-IMPLEMENTATION-BACKLOG.md) and [`MANUAL-VERIFICATION-REGISTER.md`](./MANUAL-VERIFICATION-REGISTER.md). This earlier draft is kept as history; its `CB-`/`MV-` IDs and its phase 3–9 titles are replaced by the new documents. Where the two differ, follow the master roadmap.

> **Project:** PashuMitra (TECH4BHARAT 2026 — Problem 6.2)
> **Status:** Living document. Last audited against the repository on `2026-12-08`.
> **Organization:** By complete product phase. Work is **not** divided by Person A / B / C. Earlier documents that use that split (`docs/03`, `docs/06`, `docs/07`, `docs/decisions/`, `docs/team-handoff/`) are preserved unchanged as implementation history; this roadmap supersedes their task ordering and ownership framing.
> **Rule for status:** A deliverable is marked ✅ only if code or documentation for it exists in the repository **and** it was verified as described. Planned or partial work is never marked complete.

---

## 1. Status Legend

| Marker | Meaning |
| :--- | :--- |
| ✅ **Done** | Exists in the repo and verified (automated test, build, or file inspection). |
| 🟡 **Partial** | Exists but is incomplete, not integrated, or only verified in an isolated environment. |
| ⬜ **Not started** | No implementing code in the repo (schema drafts or docs alone do not count). |
| 🔒 **Manual** | Needs a human, real device, domain expert, or real-world integration. Tracked in the Manual Verification Register (Section 4). |

Backlog IDs (`CB-xx`) refer to the Claude Implementation Backlog (Section 5). Manual IDs (`MV-xx`) refer to the Manual Verification Register (Section 4).

---

## 2. Phase Status Summary

| # | Phase | Status | One-line state |
| :-: | :--- | :--- | :--- |
| 1 | Foundation & Project Setup | 🟡 Partial | Environment, repo, docs, PWA shell, backend skeleton exist; live PostGIS unverified, no icons, no CI. |
| 2 | Offline Infrastructure & Sync | 🟡 Partial | IndexedDB, queue, sync client and `/sync/batch` implemented and unit-tested; not wired into the UI, no auth, live Postgres unverified. |
| 3 | Animal Identification (KNOW) | ⬜ Not started | Only draft schema fields exist. |
| 4 | Voice Input & Output | ⬜ Not started | Only ADR-005 and handoff notes exist. |
| 5 | Veterinary Intelligence (WATCH) | ⬜ Not started | Triage rules, RAG Q&A and reminders are not implemented. |
| 6 | Agent Orchestration | 🟡 Partial | Deterministic state machine, persistence, approval gate and API implemented (SQLite-tested); no real adapters or UI. |
| 7 | Veterinary Coordination (ACT) | ⬜ Not started | `Vet` model and seed script only; no nearest-vet query, dispatch or retry flow. |
| 8 | Family Approvals & Insurance | 🟡 Partial | Backend approval gate exists; no family-facing UI, no claim draft. |
| 9 | Offline Community Workflows | ⬜ Not started | No paravet batch sync, cooperative dashboard or outbreak map. |
| 10 | User Experience & Accessibility | 🟡 Partial | App shell, home, bottom nav and connectivity badge only; section pages are placeholders. |
| 11 | Integration, Testing & Security | 🟡 Partial | Unit tests only (27 backend, 29 frontend); no E2E, no auth, no security review. |
| 12 | Final Demonstration | ⬜ Not started | No demo data set, script or rehearsal. |

**Verification performed for this audit (`2026-12-08`):** `pytest` → 27 passed; `alembic heads` → `20261207_0004`; `vitest run` → 3 files, 29 tests passed. Docker was not running, so nothing was verified against live PostgreSQL/PostGIS.

---

## 3. Phase Details

### Phase 1 — Foundation & Project Setup — 🟡 Partial

**Goal:** A reproducible environment, agreed architecture, and a runnable skeleton for frontend and backend.

| Deliverable | Status | Evidence / Note |
| :--- | :--- | :--- |
| Python 3.11.15 venv (`./pashumitra/`) | ✅ | `log.txt` Task 1 |
| Repository structure, `.gitignore`, README | ✅ | `docs/02-repository-structure.md` |
| System architecture & ADRs | ✅ | `docs/03-system-architecture.md`, `docs/decisions/architecture-decisions.md` |
| React + Vite + TS PWA shell, manifest, Workbox service worker | ✅ | `frontend/`, `vite.config.ts`; build passes |
| Connectivity badge (Online/Offline) | ✅ | `useOnlineStatus.ts`, `ConnectivityBadge.tsx` |
| FastAPI app, `/health`, `/health/db`, config | ✅ | `backend/app/`; health tests pass |
| PostGIS Docker Compose, Alembic migrations 0001–0004 | 🟡 | Compose config validates; **migrations never run against live Postgres** (MV-01) |
| Simulated vet seed script | 🟡 | Idempotency tested on SQLite; live PostGIS run pending (MV-01) |
| PWA icons (192×192, 512×512) | ⬜ | Manifest has no `icons` entries (CB-01) |
| Linting / CI pipeline | 🟡 | `oxlint` exists for frontend; no backend linter, no CI (CB-02) |
| Decision sign-off recorded (ADR-008/009/010/011) | 🟡 | Still marked "Proposed"; code already follows them (MV-02) |
| Initial git commit | ✅ | `68f416f` (branch `main`) |

**Exit criteria:** Fresh clone → documented commands start frontend, backend and live PostGIS; migrations and seed succeed; PWA is installable with icons; CI runs tests.

---

### Phase 2 — Offline Infrastructure & Sync — 🟡 Partial

**Goal:** All farmer actions work offline, persist, and sync exactly once on reconnect.

| Deliverable | Status | Evidence / Note |
| :--- | :--- | :--- |
| IndexedDB storage via Dexie (`animals`, `cases`, `vets`, sync queue) | ✅ | `frontend/src/offline/db.ts`, `repositories.ts`; 7 tests |
| Persistent offline queue (idempotency keys, retries, status transitions, crash recovery, stale-attempt guard) | ✅ | `queue/queueService.ts`; 12 tests |
| Sync client (batch POST, per-item reconciliation, ambiguity-safe) | ✅ | `sync/syncService.ts`; 10 tests |
| Backend `POST /api/v1/sync/batch` with idempotency and conflict detection | ✅ | `sync_service.py`; 17 tests incl. conflict, rollback, mass-assignment |
| Queue/sync wired into UI (create animal/case from the app, auto-sync on reconnect) | ⬜ | `runSync` / enqueue are not called from any component (CB-03) |
| Pending-count / sync-state indicator in UI | ⬜ | Not built (CB-04) |
| Typed API client and configurable base URL | ⬜ | No `fetch` client or env config (CB-03) |
| Conflict-resolution policy beyond idempotency | ⬜ | Undefined (MV-03, CB-05) |
| Auth / household authorization on sync | ⬜ | Open endpoint (CB-06, Phase 11) |
| Concurrency behaviour on real PostgreSQL | 🟡 | Tested on SQLite only (MV-01) |
| Offline behaviour on a real phone | ⬜ | (MV-04) |

**Exit criteria:** Create records on a phone in airplane mode → reconnect → records appear on server once, even if sync is retried; verified on live Postgres and a real Android device.

---

### Phase 3 — Animal Identification (KNOW) — ⬜ Not started

**Goal:** Identify an animal offline from a muzzle/face photo, enrol new animals, fall back to ear-tag entry.

| Deliverable | Status |
| :--- | :--- |
| Muzzle/face image dataset and consent process | ⬜ 🔒 (MV-05) |
| Model selection, fine-tuning, quantisation, browser export | ⬜ 🔒 (MV-06) |
| In-browser inference + embedding + cosine matching module | ⬜ (CB-07, after model exists) |
| Camera capture UI, photo storage in IndexedDB | ⬜ (CB-08) |
| Thresholds: auto-match / confirm / unknown | ⬜ 🔒 (MV-07) |
| Manual ear-tag fallback and low-confidence confirmation flow | ⬜ (CB-09) |
| `muzzle_embedding_ref` storage decision | ⬜ 🔒 (MV-08) |
| Accuracy evaluation on real animals | ⬜ 🔒 (MV-09) |

**Existing groundwork:** Draft `Animal` fields in `docs/06-shared-data-schemas.md`; `Animal` model and repository with `gov_tag_id`. **Exit criteria:** Documented accuracy on a labelled test set; low-confidence cases never auto-assign.

---

### Phase 4 — Voice Input & Output — ⬜ Not started

**Goal:** Farmers can speak observations and hear alerts in their local language, degrading to taps offline.

| Deliverable | Status |
| :--- | :--- |
| STT provider choice and target language(s) | ⬜ 🔒 (MV-10) |
| Voice capture component → `farmer_observations` | ⬜ (CB-10) |
| TTS spoken alerts / checklist prompts | ⬜ (CB-11) |
| Tap-based symptom checklist fallback when offline/STT fails | ⬜ (CB-12) |
| Accuracy and noise testing with real speakers | ⬜ 🔒 (MV-11) |

**Exit criteria:** A full observation can be captured by voice online and by taps offline; unavailable STT returns a structured error, never a guess.

---

### Phase 5 — Veterinary Intelligence (WATCH) — ⬜ Not started

**Goal:** Safe, grounded triage, guideline Q&A and proactive reminders.

| Deliverable | Status |
| :--- | :--- |
| Emergency red-flag rule set and urgency categories | ⬜ 🔒 (MV-12) |
| Deterministic on-device checklist engine | ⬜ (CB-13, after rules approved) |
| Guideline corpus and citation format | ⬜ 🔒 (MV-13) |
| RAG Q&A service with citations and out-of-scope refusal | ⬜ (CB-14) |
| Vaccination / breeding reminder rules and scheduler | ⬜ 🔒 rules (MV-14), ⬜ engine (CB-15) |
| Safety evaluation scenarios and metrics | ⬜ (CB-16), 🔒 review (MV-15) |

**Existing groundwork:** The agent already refuses diagnose/prescribe requests (Phase 6). **Exit criteria:** Veterinary-reviewed rules; every RAG answer cites a source or refuses; scripted safety scenarios pass.

---

### Phase 6 — Agent Orchestration — 🟡 Partial

**Goal:** A deterministic, auditable agent that understands a case, plans, acts, checks, and recovers.

| Deliverable | Status | Evidence / Note |
| :--- | :--- | :--- |
| State machine with validated transitions and terminal states | ✅ | `agents/state_machine.py` |
| `agent_runs` persistence, append-only `action_history` | ✅ | model + migration 0004 |
| Safety refusal (diagnose / prescribe) | ✅ | keyword-based, `orchestrator.py`; 10 agent tests |
| Retry limit, duplicate-action prevention, escalation | ✅ | tested |
| Agent API (start, inspect, approval, outcome) | ✅ | `/api/v1/agent/runs…` |
| Clarification wait on ambiguous input | ✅ | `WAITING_FOR_EXTERNAL_RESPONSE` |
| Per-animal case memory across runs | ⬜ | Not implemented (CB-17) |
| Adapters to triage/RAG/identification outputs | ⬜ | Blocked on Phases 3 and 5 (CB-18 for mock adapters) |
| Safety check beyond keyword matching | ⬜ | Keyword list can be bypassed; needs review (CB-19, MV-15) |
| Agent verified on live PostgreSQL | 🟡 | SQLite only (MV-01) |
| Agent visible in the UI | ⬜ | (CB-20) |

**Exit criteria:** Emergency case runs end-to-end with real triage output, never bypasses approval, and every step appears in `action_history`.

---

### Phase 7 — Veterinary Coordination (ACT) — ⬜ Not started

**Goal:** Find the nearest vet/paravet, send a case summary, and retry the next vet if there is no response. All external contact is **SIMULATED** and visibly labelled.

| Deliverable | Status | Note |
| :--- | :--- | :--- |
| `Vet` model with `is_simulated`, seeded fictional vets | 🟡 | Exists; live seed pending (MV-01) |
| PostGIS nearest-vet query (`ST_DWithin`, ranked) | ⬜ | **Not implemented** — earlier plan listed it as an acceptance criterion (CB-21) |
| Case summary builder | ⬜ | (CB-22) |
| Simulated dispatch (SMS/WhatsApp-style) with `SIMULATED` label | ⬜ | (CB-23) |
| No-response timeout → retry next nearest vet | ⬜ | State machine supports retry; vet loop does not exist (CB-24) |
| Vet response simulator for demos | ⬜ | (CB-25) |
| Real vet / SMS integration | ⬜ 🔒 | Out of MVP scope unless decided (MV-16) |

**Exit criteria:** Emergency flag → ranked vets → simulated dispatch → timeout → next vet, all in `action_history` with `is_simulated: true`.

---

### Phase 8 — Family Approvals & Insurance — 🟡 Partial

**Goal:** Nothing involving money, legal commitment or personal data proceeds without explicit family approval; draft insurance claims.

| Deliverable | Status | Note |
| :--- | :--- | :--- |
| Non-bypassable, action-specific approval gate (backend) | ✅ | `assert_action_permitted`; approval must match `action_id` |
| Reject → `FAILED` without execution | ✅ | tested |
| Family-facing approval screen (offline-capable) | ⬜ | (CB-26) |
| Who counts as "family" / approver identity | ⬜ 🔒 | (MV-17) |
| Insurance claim draft payload and generator | ⬜ | (CB-27) |
| Claim field requirements from a real insurer | ⬜ 🔒 | (MV-18) |
| Simulated claim submission (`SIMULATED`) | ⬜ | (CB-28) |

**Exit criteria:** Claim draft is shown, approved or rejected by a family member in the UI, submitted only after approval, and audited.

---

### Phase 9 — Offline Community Workflows — ⬜ Not started

**Goal:** Paravets and cooperatives work across many households with intermittent connectivity.

| Deliverable | Status |
| :--- | :--- |
| Paravet multi-household batch entry and batch sync | ⬜ (CB-29) |
| Cooperative dashboard (coverage, health trends) | ⬜ (CB-30) |
| Outbreak map / geo aggregation (PostGIS) | ⬜ (CB-31) |
| Roles and permissions (farmer, paravet, cooperative) | ⬜ (CB-06, MV-19) |
| Assisted onboarding flow | ⬜ 🔒 (MV-20) |

**Exit criteria:** A paravet enters records for several households offline and syncs once; the cooperative view reflects them.

---

### Phase 10 — User Experience & Accessibility — 🟡 Partial

**Goal:** A usable, low-literacy, voice-first interface on low-end Android devices.

| Deliverable | Status | Note |
| :--- | :--- | :--- |
| App shell, header, bottom nav (KNOW/WATCH/ACT), connectivity badge | ✅ | |
| Home page | 🟡 | Shows "Coming Soon" stage cards |
| Section pages (KNOW / WATCH / ACT) | ⬜ | `PlaceholderPage` only |
| Animal list / detail / enrolment screens | ⬜ | (CB-32) |
| Case creation and case detail screens | ⬜ | (CB-33) |
| `SIMULATED` badges throughout UI | ⬜ | (CB-34) |
| Local-language UI strings (i18n) | ⬜ | (CB-35), 🔒 translation review (MV-21) |
| Accessibility (contrast, touch targets, screen reader) | ⬜ | (CB-36), 🔒 audit (MV-22) |
| Usability test with farmers/paravets | ⬜ 🔒 | (MV-23) |
| Low-end device performance | ⬜ 🔒 | (MV-04) |

---

### Phase 11 — Integration, Testing & Security — 🟡 Partial

**Goal:** Everything works together and is safe to demonstrate.

| Deliverable | Status | Note |
| :--- | :--- | :--- |
| Frontend unit tests (Vitest + fake-indexeddb) | ✅ | 29 passing |
| Backend tests (pytest) | ✅ | 27 passing, SQLite |
| Test suite on live PostgreSQL/PostGIS | ⬜ | (CB-37 adds the config; MV-01 runs it) |
| End-to-end offline → online → agent tests | ⬜ | (CB-38) |
| Integration with real Phase 3/4/5 modules | ⬜ | After those phases |
| Shared schema freeze (ADR-012) | ⬜ 🔒 | Draft only (MV-02); contract tests (CB-39) |
| Authentication and household authorization | ⬜ | Not implemented (CB-06) |
| Input validation, rate limiting, CORS, secrets handling review | ⬜ | (CB-40), 🔒 review (MV-24) |
| PWA offline and installability audit (Lighthouse) | ⬜ | (CB-41), 🔒 on device (MV-04) |
| CI pipeline | ⬜ | (CB-02) |

---

### Phase 12 — Final Demonstration — ⬜ Not started

| Deliverable | Status |
| :--- | :--- |
| Scripted demo scenarios (identify → emergency → vet retry → approval → claim) | ⬜ (CB-42) |
| Fictional, `SIMULATED`-labelled demo seed data | ⬜ (CB-43) |
| One-command demo environment | ⬜ (CB-44) |
| Offline-fallback demo plan (pre-cached, airplane-mode) | ⬜ 🔒 (MV-25) |
| Full rehearsal on the demo device and network | ⬜ 🔒 (MV-25) |
| Pitch, slides, and Q&A preparation | ⬜ 🔒 (MV-26) |
| Deployment of backend and PWA | ⬜ 🔒 (MV-27) |

---

## 4. Manual Verification Register

Items needing a human, real device, domain expertise, or a real-world integration. Claude cannot close these through code and automated tests.

| ID | Phase | Item | Why manual | Status |
| :--- | :-: | :--- | :--- | :--- |
| MV-01 | 1, 2, 6, 7 | Start Docker Desktop; run `docker compose up -d`, `alembic upgrade head`, `python -m app.services.seed_vets`, and the backend tests against live PostGIS (including concurrent duplicate sync) | Docker daemon was not running in every audit; needs the host | ⬜ Open |
| MV-02 | 1, 11 | Team decision on ADR-008/009/010/011/013 sign-off and **ADR-012 shared schema freeze** | Human agreement | ⬜ Open |
| MV-03 | 2 | Decide conflict-resolution policy (last-write-wins vs. field merge vs. manual) | Product decision | ⬜ Open |
| MV-04 | 1, 2, 10, 11 | Test on a real low-end Android phone: install PWA, airplane-mode create → reconnect sync, performance | Real device | ⬜ Open |
| MV-05 | 3 | Collect muzzle/face images with owner consent | Real animals, consent | ⬜ Open |
| MV-06 | 3 | Select, fine-tune and quantise the vision model | Needs data, GPU, expertise | ⬜ Open |
| MV-07 | 3 | Choose auto-match / confirm / unknown thresholds | Needs evaluation data | ⬜ Open |
| MV-08 | 3 | Decide where `muzzle_embedding_ref` lives (local only vs. synced) | Privacy/product decision | ⬜ Open |
| MV-09 | 3 | Measure identification accuracy on real animals | Real-world data | ⬜ Open |
| MV-10 | 4 | Pick STT/TTS provider and target local language(s) | Product + vendor decision | ⬜ Open |
| MV-11 | 4 | Test speech accuracy with real speakers, accents, noise | Real users | ⬜ Open |
| MV-12 | 5 | **Veterinary review of emergency red-flag rules** and urgency categories | Domain expertise, safety-critical | ⬜ Open |
| MV-13 | 5 | Choose and license the guideline corpus; verify citations | Domain + legal | ⬜ Open |
| MV-14 | 5 | Validate vaccination/breeding reminder intervals | Domain expertise | ⬜ Open |
| MV-15 | 5, 6 | Review safety refusals and evaluation results | Human safety review | ⬜ Open |
| MV-16 | 7 | Decide whether any real vet/SMS integration is in scope | Product decision | ⬜ Open |
| MV-17 | 8 | Define family-approver identity and authority | Product/legal decision | ⬜ Open |
| MV-18 | 8 | Obtain real insurer claim field requirements | Real-world integration | ⬜ Open |
| MV-19 | 9 | Define user roles and permissions policy | Product decision | ⬜ Open |
| MV-20 | 9 | Validate assisted-onboarding flow with a real operator | Real users | ⬜ Open |
| MV-21 | 10 | Review local-language translations | Native speaker | ⬜ Open |
| MV-22 | 10 | Accessibility audit with assistive tech | Human/device | ⬜ Open |
| MV-23 | 10 | Usability test with farmers and paravets | Real users | ⬜ Open |
| MV-24 | 11 | Independent security review / pen-test of API and PWA | Human expertise | ⬜ Open |
| MV-25 | 12 | Full demo rehearsal on demo device/network; airplane-mode run | Real device/network | ⬜ Open |
| MV-26 | 12 | Prepare pitch, slides and Q&A | Human | ⬜ Open |
| MV-27 | 12 | Deploy backend and PWA to a hosted environment | Accounts, credentials | ⬜ Open |

---

## 5. Claude Implementation Backlog

Unfinished work that can be done through code and automated tests. Items marked *(blocked)* need a Manual Verification item or an upstream phase first. Nothing here has been started in this task.

| ID | Phase | Task | Depends on |
| :--- | :-: | :--- | :--- |
| CB-01 | 1 | Add 192×192 and 512×512 PWA icons and manifest `icons` | — |
| CB-02 | 1, 11 | Add CI (frontend lint/test/build, backend pytest) and a backend linter | — |
| CB-03 | 2 | Typed API client, env-based base URL, and wire enqueue + `runSync` into the app (auto-sync on reconnect) | — |
| CB-04 | 2 | Pending-count / sync-state indicator (`Synced`, `Pending`, `Syncing`, `Error`) | CB-03 |
| CB-05 | 2 | Implement the chosen conflict policy with tests | MV-03 |
| CB-06 | 2, 9, 11 | Authentication and household-level authorization on sync and agent endpoints | MV-19 |
| CB-07 | 3 | Browser inference + embedding + cosine matching module (mock model first) | MV-06 *(real model)* |
| CB-08 | 3 | Camera capture UI and photo storage in IndexedDB | — |
| CB-09 | 3 | Ear-tag fallback and low-confidence confirmation flow | MV-07 |
| CB-10 | 4 | Voice capture component (provider adapter, structured unavailable error) | MV-10 |
| CB-11 | 4 | TTS spoken alerts | MV-10 |
| CB-12 | 4 | Tap-based symptom checklist fallback | — |
| CB-13 | 5 | On-device deterministic red-flag checklist engine | MV-12 |
| CB-14 | 5 | RAG Q&A service with citations and refusals | MV-13 |
| CB-15 | 5 | Reminder rule engine and scheduler | MV-14 |
| CB-16 | 5 | Scripted safety evaluation scenarios and metrics | MV-12, MV-13 |
| CB-17 | 6 | Per-animal case memory across agent runs | — |
| CB-18 | 6 | Typed adapter interfaces with mock identification/triage/RAG adapters | — |
| CB-19 | 6 | Harden safety refusal beyond keyword matching; add bypass tests | MV-15 |
| CB-20 | 6 | Agent run viewer in the UI (state, history, approvals) | CB-03 |
| CB-21 | 7 | PostGIS nearest-vet query (`ST_DWithin`, ranked) with tests | MV-01 *(live run)* |
| CB-22 | 7 | Case summary builder | — |
| CB-23 | 7 | Simulated dispatch service, labelled `SIMULATED` | — |
| CB-24 | 7 | No-response timeout and next-nearest-vet retry loop in the agent | CB-21, CB-23 |
| CB-25 | 7 | Vet response simulator for demos and tests | CB-23 |
| CB-26 | 8 | Family approval screen (offline-capable) | CB-03, MV-17 |
| CB-27 | 8 | Insurance claim draft payload and generator | MV-18 |
| CB-28 | 8 | Simulated claim submission | CB-27 |
| CB-29 | 9 | Paravet multi-household batch entry and sync | CB-03, CB-06 |
| CB-30 | 9 | Cooperative dashboard | CB-06 |
| CB-31 | 9 | Outbreak map / geo aggregation | CB-21 |
| CB-32 | 10 | Animal list, detail and enrolment screens | CB-03 |
| CB-33 | 10 | Case creation and case detail screens | CB-03 |
| CB-34 | 10 | `SIMULATED` badges across the UI | — |
| CB-35 | 10 | i18n framework and string externalization | — |
| CB-36 | 10 | Accessibility fixes (contrast, targets, ARIA) | — |
| CB-37 | 11 | Run backend tests against PostGIS via a Postgres test profile and CI service | — |
| CB-38 | 11 | End-to-end offline → online → agent tests | CB-03, CB-24 |
| CB-39 | 11 | Contract tests for shared schemas after freeze | MV-02 |
| CB-40 | 11 | Input validation, rate limiting, CORS and secrets review | — |
| CB-41 | 11 | Lighthouse PWA/offline audit in CI | CB-01 |
| CB-42 | 12 | Scripted demo scenarios | Phases 6–8 |
| CB-43 | 12 | Fictional `SIMULATED` demo seed data | — |
| CB-44 | 12 | One-command demo environment | CB-43 |

**Suggested order:** CB-01, CB-02, CB-03, CB-04, CB-18 and CB-37 can start immediately. After MV-01: CB-21, CB-23, CB-24, CB-25. After MV-12: CB-13.

---

## 6. Known Gaps in Previously Written Documents (not edited)

These older documents are kept as written. Read them with these corrections:
- `docs/07-day2-implementation-plan.md` lists a nearest-vet `ST_DWithin` query as a Task 2.4 criterion; **it was not implemented** (CB-21).
- `docs/02-repository-structure.md` shows a planned `docs/` index and `frontend/src/sync/`, `services/`, `schemas/` folders that differ from what exists; sync lives in `frontend/src/offline/sync/`.
- `docs/decisions/architecture-decisions.md` still labels ADR-008 to ADR-011 "Proposed"; they are implemented in code (see MV-02).
- `docs/03` and `docs/06` use Person A/B/C ownership; see the handoff docs for the original split.
