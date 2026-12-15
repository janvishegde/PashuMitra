# Architecture Decision Records (ADRs) — PashuMitra

> **Governance Note:** Decisions below are strictly separated into:
> 1. **Source-specified project requirements** (from the PashuMitra proposal).
> 2. **Person A implementation decisions** (selected for Person A's scope; full-team approval is not claimed where not obtained).
> 3. **Decisions awaiting joint agreement** (cross-team contracts).
> 4. **Decisions requiring Person B or Person C confirmation**.

---

## Category 1: Source-Specified Project Requirements

### ADR-001: Python 3.11 for Backend, RAG, and Agent Orchestration
- **Decision:** Use Python 3.11 as the core language for backend services, ML/RAG pipelines, and agent orchestration.
- **Role & Architecture Fit:** Powers Layer B (Cloud/Server) APIs, sync, RAG, and agent state machine; aligns with `./pashumitra/` (`Python 3.11.15`).
- **Dependencies & Compatibility:** Shared by Person A (backend/agent) and Person C (RAG/triage/eval).
- **Status:** Source-specified (Approved by project proposal).

### ADR-002: PostgreSQL + PostGIS for Relational and Geospatial Data
- **Decision:** Use PostgreSQL with the PostGIS extension as the primary backend database.
- **Role & Architecture Fit:** Authoritative store for `Animal`, `Case`, `Vet`, idempotency keys, nearest-vet spatial queries (`ST_DWithin`), and cooperative outbreak maps.
- **Dependencies & Compatibility:** Requires PostgreSQL + PostGIS (provisionable via Docker `postgis/postgis`); Person A owns schema/migrations, Person C consumes geo aggregations.
- **Status:** Source-specified (Approved by project proposal; Person A proceeds with local setup).

### ADR-003: Installable Voice-First, Offline-First PWA
- **Decision:** Deliver the farmer/paravet frontend as an installable Progressive Web App (PWA) with voice-first UX and offline-first persistence.
- **Role & Architecture Fit:** Layer A (On-Device/Phone) shell ensuring core functionality without internet.
- **Dependencies & Compatibility:** Person A owns shell, local storage, and sync; Person B plugs in voice and on-device ID.
- **Status:** Source-specified (Approved by project proposal).

### ADR-004: On-Device Quantised Vision Model for Animal Identification
- **Decision:** Run a fine-tuned, quantised pretrained vision model in the browser for muzzle/face embeddings and cosine-similarity matching.
- **Role & Architecture Fit:** Enables offline animal identification in Layer A without uploading raw images over poor networks.
- **Dependencies & Compatibility:** Person B exports browser-compatible model; Person A caches model assets via PWA Service Worker.
- **Status:** Source-specified (Model choice & thresholds pending Person B confirmation).

### ADR-005: Existing Speech-to-Text Service for Local Language
- **Decision:** Use an existing speech-to-text (STT) service supporting the target local language.
- **Role & Architecture Fit:** Converts farmer voice into text for `Case.farmer_observations` and RAG queries.
- **Dependencies & Compatibility:** Must degrade gracefully to tap-based checklists if offline.
- **Status:** Source-specified (Provider & offline fallback pending Person B confirmation).

### ADR-006: Simulated External Stakeholder Integrations for Hackathon MVP
- **Decision:** Simulate veterinarian contact, insurer claim submission, and SMS/WhatsApp notifications, visibly labelled `SIMULATED`.
- **Role & Architecture Fit:** Allows reliable end-to-end demonstration of `ACT` and `CHECK`/`CONTINUE` vet retry loops.
- **Dependencies & Compatibility:** All UI badges, `Vet` records (`is_simulated: true`), and `action_history` logs must carry `SIMULATED` indicators.
- **Status:** Source-specified (Approved by project proposal).

---

## Category 2: Person A Implementation Decisions

> *Note: These choices govern Person A's App & Agent implementation. Person A may proceed using modular adapters, without claiming full-team sign-off where joint/B/C confirmation is still pending.*

### ADR-007: Frontend Stack — React + Vite + TypeScript + `vite-plugin-pwa`
- **Decision:** Use React, Vite, and TypeScript with `vite-plugin-pwa` for the frontend PWA shell.
- **Role & Architecture Fit:** Provides the installable Layer A PWA shell, Workbox precaching, and typed interfaces for Person B/C components.
- **Dependencies & Compatibility:** Requires Node.js/npm; Person B and C UI components must integrate cleanly as React/TypeScript modules.
- **Status:** **Approved for implementation** (Approved by user/Person A on `2026-12-07`; implemented in `frontend/`).

### ADR-008: Backend Web Framework — Python 3.11 + FastAPI
- **Decision:** Use FastAPI on Python 3.11 for the backend REST API, sync endpoint, and agent service.
- **Role & Architecture Fit:** Hosts Layer B endpoints with Pydantic validation and automatic OpenAPI docs for Person B/C integration.
- **Dependencies & Compatibility:** Depends on Python 3.11 (`./pashumitra/`), Pydantic, Uvicorn, and PostgreSQL/PostGIS drivers; compatible with Person C's Python RAG/triage modules.
- **Status:** **Approved for provisional implementation by the project owner on 2026-12-08.** Formal team approval is still pending (MV-1.2); this is an implementation authorisation, not a team sign-off. Earlier status: Proposed by Person A.

### ADR-009: Browser Offline Persistence — IndexedDB via Dexie.js
- **Decision:** Use IndexedDB wrapped with **Dexie.js** for browser offline storage (`animals`, `cases`, `vets`, `sync_queue`).
- **Role & Architecture Fit:** Provides structured, persistent, asynchronous local storage in Layer A that survives app closes and supports binary photo blobs.
- **Dependencies & Compatibility:** Frontend npm dependency (`dexie`); if Person B stores embeddings locally, Dexie tables can accommodate `muzzle_embedding_ref` cleanly.
- **Status:** **Approved for provisional implementation by the project owner on 2026-12-08.** Formal team approval is still pending (MV-1.2); this is an implementation authorisation, not a team sign-off. Earlier status: Proposed by Person A.

### ADR-010: Synchronization — REST Batch Synchronization with UUID Idempotency Keys
- **Decision:** Synchronize offline `Queue Item`s over HTTPS REST batch endpoints using client-generated UUID `idempotency_key`s and per-item status responses.
- **Role & Architecture Fit:** Bridges Layer A's offline queue and Layer B's PostgreSQL store, preventing duplicate submissions on retries or mid-sync disconnects.
- **Dependencies & Compatibility:** Depends on `ADR-008` (FastAPI), `ADR-009` (Dexie.js), and `Queue Item` schema (`docs/06-shared-data-schemas.md`).
- **Status:** **Approved for provisional implementation by the project owner on 2026-12-08.** Formal team approval is still pending (MV-1.2); this is an implementation authorisation, not a team sign-off. **Amended 2026-12-08:** conflict handling is version-based optimistic concurrency (ADR-015, replacement), not last-write-wins.

### ADR-011: Agent Orchestration — Explicit Deterministic Python State Machine
- **Decision:** Implement `Understand → Plan → Act → Check → Continue` as an explicit, deterministic Python state machine.
- **Role & Architecture Fit:** Executes Layer B agent transitions, enforces non-bypassable `family_approval_status` gates, and logs `action_history` for vet no-response retries.
- **Dependencies & Compatibility:** Consumes Person C's triage/RAG outputs and Person A's PostGIS `Vet` lookup via typed Python adapters.
- **Status:** **Approved for provisional implementation by the project owner on 2026-12-08.** Formal team approval is still pending (MV-1.2); this is an implementation authorisation, not a team sign-off. Amended by ADR-016 (urgent escalation waits for a vet response with next-vet fallback).

### ADR-013: Testing Strategy — Frontend, Backend, and Integration Tests
- **Decision:** Establish automated frontend unit tests (Vitest + `fake-indexeddb`), backend/agent tests (`pytest` + `httpx`), and end-to-end offline-to-online sync integration tests.
- **Role & Architecture Fit:** Verifies offline queue resilience, idempotency, PostGIS queries, non-bypassable approval gates, and Person C's safety evaluation scenarios.
- **Dependencies & Compatibility:** Uses shared fictional fixtures aligned with `docs/06-shared-data-schemas.md`; compatible with Person C's evaluation metrics.
- **Status:** **Approved for provisional implementation by the project owner on 2026-12-08.** Formal team approval is still pending (MV-1.2); this is an implementation authorisation, not a team sign-off. Direction: Vitest, fake-indexeddb, pytest, httpx.

---

## Category 3: Decisions Awaiting Joint Team Agreement

### ADR-012: Shared Data Contracts Freeze (`docs/06-shared-data-schemas.md`)
- **Decision:** Agree on and freeze shared data schemas for `Animal`, `Case`, `Queue Item`, and `Vet` (`docs/06-shared-data-schemas.md` & `docs/team-handoff/shared-integration-agreement.md`).
- **Role & Architecture Fit:** Single source of truth for cross-module integration across Persons A, B, and C.
- **Dependencies & Compatibility:** Impacts IndexedDB types, FastAPI Pydantic models, Person B outputs, and Person C triage/RAG payloads.
- **Status:** **Pending joint team agreement** (unchanged by the 2026-12-08 owner decisions; the shared schema freeze stays open).

---

## Category 4: Decisions Requiring Person B or Person C Confirmation

- **Person B Confirmations Required:**
  - Vision model selection, quantisation format, and inference runtime (`ADR-004`).
  - Confidence thresholds for auto-match vs. `needs_user_confirmation` vs. unknown animal.
  - Muzzle embedding storage location (`muzzle_embedding_ref`: local IndexedDB only vs. synced to PostgreSQL).
  - Local-language STT/TTS provider and offline fallback behaviour (`ADR-005`).
- **Person C Confirmations Required:**
  - Final `triage_urgency` categories, emergency red-flag rules, and justification.
  - RAG guideline sources, citation format, and `rag_refusal_reason` taxonomy.
  - Vaccination/breeding reminder rule intervals and safety evaluation metrics.

---

## Category 5: Regional Scope Decision (added 2026-12-08)

### ADR-014: MVP Region, Language and Species — Bengaluru and Nearby Karnataka
- **Decision:** Scope the MVP to livestock households in **Bengaluru and nearby districts of Karnataka** (Bengaluru Urban, Bengaluru Rural, Ramanagara, Kolar, Chikkaballapura, Tumakuru, Mandya). Primary interface and voice language is **Kannada** (`kn-IN`) with **English** as fallback. The MVP species group is **dairy cattle** (cross-bred and indigenous cows); other species are later.
- **Reasoning:** The project idea document requires one species group, one language and one end-to-end story for the finale. Karnataka has a large dairy-cooperative network, and a single district cluster makes field research, consented photo collection, vet/paravet directory building and a paravet-as-sync-bridge pilot practical.
- **Consequences:** UI strings, speech (STT/TTS), triage wording and guideline sources must support Kannada; simulated vets are placed around Bengaluru and nearby districts; reminder rules and the government ear-tag format must be validated for Karnataka dairy cattle.
- **Not verified:** whether browser or cloud speech services support Kannada well enough on target phones (MV-4.1, MV-4.3); the ear-tag number format and local vaccination schedules (MV-3.x, MV-5.3); which cooperative to approach (MV-12.4).
- **Status:** **Approved provisionally by the project owner on 2026-12-08 as pilot assumptions.** The exact district list and real-world coverage are **pending verification** (MV-12.5). Does not change ADR-001 to ADR-013.

---

## Category 6: Sync Conflicts (added 2026-12-08, replaced 2026-12-08)

### ADR-015 (REJECTED, superseded): Last-Write-Wins Conflict Policy for Offline Sync
- **What it said:** The change with the later client timestamp wins; older changes return `superseded` and are silently dropped.
- **Why it was rejected (owner decision, 2026-12-08):** It can silently overwrite important animal or case records, and it trusts phone clocks. Kept here as history only.
- **Implementation note:** The code written for this ADR (`client_changed_at` columns in migration `20261208_0005`, the `superseded` result, clock clamping, tests) was **replaced on 2026-12-09 by BL-2.11** (migration `20261209_0009` drops `client_changed_at`; `superseded` is gone).

### ADR-015 (APPROVED PROVISIONALLY, replacement): Version-Based Optimistic Concurrency for Offline Sync
- **Decision:** Every animal and case row carries an integer `version`. A queued update states the `base_version` it was edited from. The server applies it only if `base_version` equals the stored version, then increments the version. Otherwise it returns an explicit **`conflict`** result carrying the current server version and record, and the losing client change is **preserved** (stored as a conflict record, not discarded). Creation uses `base_version = 0`. Nothing is overwritten silently. Client clocks are not used to decide anything.
- **Consequences:** The family (or a paravet acting for them) must resolve a conflict; a conflict view is needed (BL-9.6). The sync result vocabulary changes (`superseded` removed, `conflict` added). The idempotency design (ADR-010) is unchanged. Approvals and agent actions keep their separate action-hash binding (ADR-019).
- **Not decided:** the resolution UX (keep mine, keep theirs, merge fields) and a field-level merge rule.
- **Status:** **Approved for provisional implementation by the project owner on 2026-12-08; implemented 2026-12-09 (BL-2.11):** `version` columns, `base_version`, `conflict` result, `sync_conflicts` table, client `conflicts` store; tested on SQLite and live PostgreSQL. Resolution UX and conflict API not built. Formal team approval pending.

---

## Category 7: Agent State Model (added 2026-12-08)

### ADR-016: Urgent Escalation Waits for a Vet Instead of Ending the Run
- **Decision:** An urgent case no longer ends in terminal `ESCALATED`. It moves to `WAITING_FOR_EXTERNAL_RESPONSE` with `external_response_status = awaiting_vet`. A (simulated) vet response is recorded through `POST /api/v1/agent/runs/{id}/external-response`: `vet_accepted` completes the run; `vet_declined` or `no_response` selects the next vet (`retry_count + 1`) until `retry_limit`, after which the run ends `ESCALATED` with `no_vet_available`, meaning "farmer must call a vet directly". At most one unfinished run per case (partial unique index, migration `20261208_0006`).
- **Reasoning:** The previous model ended the run at the moment help was needed, so the retry-next-vet loop in the design could not exist. The transition table already allowed this path, so no state was added.
- **Consequences:** Real vet contact, timeouts and a worker tick are not built (BL-6.5, Phase 7); an unanswered run waits until someone records `no_response`. Everything about vet contact is labelled simulated.
- **Required safeguards (owner, 2026-12-08):** (1) an urgent case gives the farmer an immediate "call a vet now" instruction, which is never held back while waiting for a vet's reply; (2) wait for a vet response where appropriate, then try the next suitable vet; (3) record every contact attempt and its outcome (BL-7.8); (4) never say or imply that help has been dispatched when it has not; simulated contacts stay labelled SIMULATED. Safeguards 1 and 4 hold in the current screens and agent history; safeguards 2 is implemented; 3 is **not yet built** (BL-7.8, BL-7.5).
- **Status:** **Approved with safeguards by the project owner on 2026-12-08** (provisional implementation authorisation). Core flow implemented; the safeguards below are required and partly outstanding. Amends ADR-011.

---

## Category 8: Owner Decisions of 2026-12-08 (provisional implementation authorisation)

These record the owner's decisions of 2026-12-08. They authorise provisional implementation. They are **not** a formal sign-off by the whole team, and items that need a person (a vet, a translator, a real phone) remain open in the Manual Verification Register.

### ADR-017: Provider-Independent Speech Adapter
- **Decision:** Build a speech adapter that does not depend on one provider. Use browser speech recognition where supported for the first implementation. Text input is always available as a fallback. Cloud and on-device providers must be swappable behind the same interface. Do not claim reliable Kannada recognition until it is manually tested. No paid service and no API credentials yet.
- **Status:** Approved provisionally. Partly built (browser STT/TTS adapters; provider registry not built, BL-4.9). Refines ADR-005. Kannada quality unverified (MV-4.1 to 4.3).

### ADR-018: Retrieval-Based Answers with a Configurable Hosted-Model Adapter
- **Decision:** Answers come from retrieval over authoritative veterinary and livestock-care documents, with a hosted language model behind a provider-independent adapter and a mock model for automated tests. No fine-tuning. **Candidate sources (not yet approved):** Department of Animal Husbandry and Dairying (Government of India); Indian Council of Agricultural Research; National Dairy Development Board; Karnataka Department of Animal Husbandry and Veterinary Services; Karnataka Veterinary, Animal and Fisheries Sciences University. Requirements: store source metadata and citations; track document provenance; separate **verified** documents from documents **pending veterinary review**; never invent veterinary guidance; no hardcoded API key; no purchase of API credits; do not assume a Claude Pro subscription includes API access.
- **Pending:** actual document approval and the model provider and budget (MV-5.2, MV-5.6, MV-5.7).
- **Status:** Approved provisionally; **nothing implemented** (BL-5.6, 5.7, 5.9, 5.14, 5.15).

### ADR-019: Household Owner/Admin Approval
- **Decision:** For the MVP, one named household owner/admin can approve an action. Approval is action-specific, records identity and timestamp, is an explicit approve or reject, and is never reused for another action. Data models must allow delegated family members later.
- **Status:** Approved provisionally. **Typed-name approval is simulation only** until real authentication exists. **Current code (2026-12-14):** a signed-in user must be the household owner to approve (otherwise 403); with sign-in off, local development only, a typed name is recorded with `approver_verified = false`. Sign-in is forced outside development. Delegation is not built.

### ADR-020: Phone OTP Sign-In with a Mock Provider for Development
- **Decision:** Phone OTP is the intended production sign-in. For development use a replaceable **mock OTP provider**, clearly labelled as mock. Design household and role authorisation boundaries. Send no real SMS and incur no charges. Do not claim production authentication is complete.
- **Status:** Approved provisionally; mock provider and owner/member/paravet boundaries implemented; the mock runs only when `APP_ENV` is `development` or `test`. No real SMS provider.

### ADR-021: Operating Decisions (git, dependencies, hosting, SMS, vet directory)
- **Git:** local feature branches; meaningful commits after completed tasks; preserve `main`; **no push to GitHub without explicit approval**; no force-push or history rewrite.
- **Dependencies:** install what implementation and testing justify; document each new dependency and its purpose; no unnecessary packages or paid services.
- **Hosting:** the provider is deferred. Keep local-development and deployment configuration separate; document HTTPS, CORS, database hosting and environment needs for later (BL-11.17).
- **SMS:** build a provider adapter; keep SMS **simulated** until provider, credentials and budget are approved; never label simulated delivery as real.
- **Vet directory:** use authorised public directories or consenting veterinary partners; never invent real contacts or scrape private personal data; fictional entries must stay clearly labelled SIMULATED (BL-7.14).
- **Status:** Approved by the project owner 2026-12-08.

---

## Implementation Status Notes (added 2026-12-08)

These notes record what is built. **They do not approve anything:** the formal sign-off of ADR-008 to ADR-013 and the freeze of ADR-012 remain open (Manual Verification Register, MV-1.2).

| ADR | Labelled | Implemented in repo |
| :--- | :--- | :--- |
| ADR-007 React + Vite + TypeScript PWA | Approved | Yes (`frontend/`) |
| ADR-008 FastAPI | Approved provisionally 2026-12-08 | Yes (`backend/`, ruff + mypy + 32 tests) |
| ADR-009 Dexie / IndexedDB | Approved provisionally 2026-12-08 | Yes (`frontend/src/offline/db.ts`) |
| ADR-010 REST batch sync with idempotency keys | Approved provisionally 2026-12-08 (version-based conflicts) | Yes (client and `/api/v1/sync/batch`; client now auto-syncs; **code still uses last-write-wins, which was rejected; replace under BL-2.11**) |
| ADR-011 Deterministic Python state machine | Approved provisionally 2026-12-08 | Partly (`backend/app/agents/`; terminal `ESCALATED` conflicts with vet retry, see BL-6.3) |
| ADR-012 Shared schema freeze | Pending | No (`docs/06` is still a draft) |
| ADR-013 Testing strategy | Approved provisionally 2026-12-08 | Partly (unit tests, CI workflow written, live-Postgres suite written but not yet run) |

### ADR-022: Platform Roles in the Database and One Permission Table
- **Decision:** Household roles (owner, member, paravet) stay in `household_members`. Everything else (operator, knowledge admin, cooperative staff, vet, insurer, supplier, driver, JanAI Cafe helper) is a **platform role** in `user_roles` with a status (pending, active, rejected, suspended), an optional scope and a source. Every change is written to `role_audit`. Every API route must be listed in `ROUTE_PERMISSIONS` with a permission; one check runs before every route and refuses an unlisted route. Roles are asked for, never self-granted: only an operator approves, and `operator` and `knowledge_admin` cannot be requested.
- **Why:** roles were phone numbers in settings, with no history, no approval step and three separate checks. A new route could ship with no access rule.
- **Kept:** the three settings lists still work and write a row at sign-in. A suspension beats the list. With nobody holding a role the routes stay open in development and closed when sign-in is required.
- **Phase 2 (2026-12-16):** a household owner chooses a cooperative (default none); staff are pinned to one cooperative when the operator approves. A vet is pinned to one directory entry on approval and can write notes only on cases sent to that entry; those notes are the only place a diagnosis or treatment is recorded. A person can never decide their own role request. Roles carry only the details in `role_forms.py`; no ID numbers or photos.
- **Status:** Phase 1 of role-based access, started by the project owner on 2026-12-15 on the recommended defaults (formal sign-off of the matrix is MV-11.2); implemented and tested (SQLite and live PostGIS). Roles are not yet asked for or approved in the app (Phase 2).

### ADR-023: Transport requests: owner approval, coarse drivers, first accept wins
- **Decision:** A household asks for a vehicle; the owner approves sharing the pickup place and phone (ADR-019), recorded with a hash of exactly what is shared. Verified, available drivers within 5 km are offered, widening to 10 and 20 km on the owner's request. A driver sees a distance and an animal count until they accept; the one who accepts first (conditional update on the request version) gets the place and phone and the others are withdrawn. Driver bases are stored only with consent and rounded to about 1 km. A call list of drivers who chose to be listed is the fallback. No fares or payment.
- **Why:** Drivers are strangers to the household. Sharing a farm's location or a driver's home must be a choice, narrowly scoped, and nothing may be paid or promised by the app.
- **Not PostGIS:** a bounding box plus an exact distance on plain columns is enough at this size, runs in every test setup, and can move to a spatial index later.
- **Never:** this does not touch urgent vet escalation, which is never delayed (ADR-016).
- **Status:** Phase 3 of role-based access, started by the project owner on 2026-12-17; not reviewed by a person who runs real transport.

### ADR-024: Supplier offers panel: district only, approval first, owner decides sharing
- **Decision:** Feed suppliers and medicine shops are shown in a closable panel labelled Advertisement. What is shown depends on the district alone: the list route takes no animal, case or household. Offers appear only after an operator approves them. A medicine shop is a name and place, never a product, price or claim. Closing the panel hides it for 7 days. It never appears with an open health case, while the microphone listens, or for anyone not in a household. Asking a shop to get in touch needs the owner's approval, recorded like other approvals; the shop learns a name and phone only then.
- **Why:** The family's health and herd are private and an ad must never look like advice or compete with an urgent task. Medicine advice must come from a vet.
- **Not decided:** payment or placement rules; how shops are checked against a licence register.
- **Status:** Phase 4 of role-based access, started by the project owner on 2026-12-18.

