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
- **Status:** **Proposed by Person A** (Ready for Person A's provisional backend scaffolding; subject to joint team agreement for shared API contracts).

### ADR-009: Browser Offline Persistence — IndexedDB via Dexie.js
- **Decision:** Use IndexedDB wrapped with **Dexie.js** for browser offline storage (`animals`, `cases`, `vets`, `sync_queue`).
- **Role & Architecture Fit:** Provides structured, persistent, asynchronous local storage in Layer A that survives app closes and supports binary photo blobs.
- **Dependencies & Compatibility:** Frontend npm dependency (`dexie`); if Person B stores embeddings locally, Dexie tables can accommodate `muzzle_embedding_ref` cleanly.
- **Status:** **Proposed by Person A** (Subject to joint team agreement if Person B stores embeddings in the same IndexedDB instance).

### ADR-010: Synchronization — REST Batch Synchronization with UUID Idempotency Keys
- **Decision:** Synchronize offline `Queue Item`s over HTTPS REST batch endpoints using client-generated UUID `idempotency_key`s and per-item status responses.
- **Role & Architecture Fit:** Bridges Layer A's offline queue and Layer B's PostgreSQL store, preventing duplicate submissions on retries or mid-sync disconnects.
- **Dependencies & Compatibility:** Depends on `ADR-008` (FastAPI), `ADR-009` (Dexie.js), and `Queue Item` schema (`docs/06-shared-data-schemas.md`).
- **Status:** **Proposed by Person A** (Owned by Person A; payload shapes remain provisional until `ADR-012` joint agreement).

### ADR-011: Agent Orchestration — Explicit Deterministic Python State Machine
- **Decision:** Implement `Understand → Plan → Act → Check → Continue` as an explicit, deterministic Python state machine.
- **Role & Architecture Fit:** Executes Layer B agent transitions, enforces non-bypassable `family_approval_status` gates, and logs `action_history` for vet no-response retries.
- **Dependencies & Compatibility:** Consumes Person C's triage/RAG outputs and Person A's PostGIS `Vet` lookup via typed Python adapters.
- **Status:** **Proposed by Person A** (Person A can build skeleton with provisional adapters; Person C integration awaits joint contract confirmation).

### ADR-013: Testing Strategy — Frontend, Backend, and Integration Tests
- **Decision:** Establish automated frontend unit tests (Vitest + `fake-indexeddb`), backend/agent tests (`pytest` + `httpx`), and end-to-end offline-to-online sync integration tests.
- **Role & Architecture Fit:** Verifies offline queue resilience, idempotency, PostGIS queries, non-bypassable approval gates, and Person C's safety evaluation scenarios.
- **Dependencies & Compatibility:** Uses shared fictional fixtures aligned with `docs/06-shared-data-schemas.md`; compatible with Person C's evaluation metrics.
- **Status:** **Proposed by Person A** (Subject to joint team agreement on shared test fixtures).

---

## Category 3: Decisions Awaiting Joint Team Agreement

### ADR-012: Shared Data Contracts Freeze (`docs/06-shared-data-schemas.md`)
- **Decision:** Agree on and freeze shared data schemas for `Animal`, `Case`, `Queue Item`, and `Vet` (`docs/06-shared-data-schemas.md` & `docs/team-handoff/shared-integration-agreement.md`).
- **Role & Architecture Fit:** Single source of truth for cross-module integration across Persons A, B, and C.
- **Dependencies & Compatibility:** Impacts IndexedDB types, FastAPI Pydantic models, Person B outputs, and Person C triage/RAG payloads.
- **Status:** **Pending joint team agreement** (Person A, Person B, and Person C must all confirm).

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
