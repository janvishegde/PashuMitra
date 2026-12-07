# PashuMitra — System Architecture and Technical Design

> **Project:** PashuMitra (TECH4BHARAT 2026 — Problem 6.2)  
> **Author / Role:** Person A (App and Agent Development)  
> **Status:** Architecture & Design Specification (Implementation choices marked `PROPOSED — PENDING TEAM APPROVAL`)

---

## 1. Project Architecture Overview

**PashuMitra** is a voice-first, offline-first livestock health management application built for rural farmers, paravets, and dairy cooperatives. The system is structured around three core product stages:

1. **KNOW**
   - Identify individual animals using muzzle or face photographs (on-device inference).
   - Maintain per-animal longitudinal health, vaccination, and breeding records.
   - Link government ear-tag IDs when available (manual entry or lookup).
2. **WATCH**
   - Track vaccination schedules and breeding cycles with proactive reminders.
   - Provide spoken triage using a deterministic, rule-based emergency checklist.
   - Deliver guideline-based Q&A via RAG with explicit source citations and strict out-of-scope refusals.
3. **ACT**
   - Locate the nearest veterinarian or paravet using geospatial queries.
   - Prepare a structured case summary with animal history, symptoms, and location.
   - Coordinate veterinary assistance, including automated follow-up and retry if a vet does not respond.
   - Draft livestock insurance claims.
   - Enforce explicit family approval before any gated submission (money, legal commitments, or personal data).

The agent retains per-animal case memory and recovers from operational failures (e.g., connectivity loss or vet non-response).

---

## 2. Three-Layer System Architecture & Component Responsibilities

### Layer A: On-Device / Phone Layer
Designed to preserve essential functionality with zero internet connectivity:
- **Installable Voice-First PWA:** Mobile-friendly Progressive Web App installable on low-end Android devices, supporting voice input and spoken alerts.
- **Local Data Storage:** Stores animal profiles, vaccination schedules, animal photographs, local case state, and cached reference data.
- **Offline Action Queue:** Persists user mutations (registrations, triage logs, case requests, paravet batch entries) while offline.
- **Connectivity Status Monitor:** Detects online/offline transitions and exposes sync state (`Synced`, `Pending`, `Syncing`, `Error`) to the UI.
- **On-Device Animal Identification Model:** Quantised vision model running in-browser to generate muzzle/face embeddings and perform cosine-similarity matching locally.
- **Rule-Based Emergency Checklist:** Deterministic red-flag rules that run locally without cloud latency or connectivity.
- **Local Case Information:** Displays active case summaries, pending approval prompts, and offline-captured context.

### Layer B: Cloud / Server Layer
Provides heavier compute, centralized persistence, and multi-stakeholder coordination when connectivity is available:
- **Python Application Server:** Hosts APIs, sync endpoints, RAG pipeline, and agent orchestration.
- **PostgreSQL + PostGIS Database:** Authoritative store for animal records, cases, action histories, approval logs, and geospatial queries (nearest vet/paravet search, outbreak heatmaps).
- **Synchronisation Service:** Receives queued client actions, enforces idempotency, validates payloads, resolves/reports conflicts, and returns reconciled state.
- **Cloud AI & RAG Processing:** Executes heavy LLM/RAG inference with citation grounding, out-of-scope refusal enforcement, and multi-step agent orchestration.

### Layer C: External Stakeholders / Integrations
Connects the platform to the broader rural livestock ecosystem:
- **Veterinarians & Paravets:** Receive case summaries, respond to escalations, and (for paravets) perform batch-sync across multiple households.
- **Dairy Cooperatives:** View regional health trends, vaccination coverage, and outbreak maps on the cooperative dashboard.
- **Livestock Insurers:** Receive drafted insurance claims after explicit family approval.
- **SMS / WhatsApp Services:** Deliver asynchronous notifications, vet escalation alerts, and reminders.
- **JanAI Café / Assisted Onboarding:** Facilitates assisted farmer onboarding and digital literacy support.

> [!IMPORTANT]
> **Hackathon MVP Simulation Notice:** For the hackathon MVP, all external **veterinarian contact, insurer submission, and SMS/WhatsApp interactions are SIMULATED** and must be visibly labelled **`SIMULATED`** in the UI, logs, and payloads.

---

## 3. High-Level System Architecture Diagram

```mermaid
flowchart TB
    subgraph Phone["Layer A: On-Device / Phone (Offline-First PWA)"]
        UI["Voice-First PWA UI"]
        Voice["Voice Input & Spoken Alerts"]
        IDModel["On-Device Vision Model (Muzzle/Face Embeddings)"]
        Rules["Rule-Based Emergency Checklist"]
        LocalDB["Local Storage (Animal Records, Photos, Cases)"]
        Queue["Offline Action Queue"]
        Conn["Connectivity Detector"]
    end

    subgraph Cloud["Layer B: Cloud / Server (Python)"]
        API["Backend API & Sync Service"]
        Agent["Agent Orchestrator (Understand-Plan-Act-Check-Continue)"]
        RAG["RAG Engine (Citations & Refusals)"]
        DB[("PostgreSQL + PostGIS")]
    end

    subgraph External["Layer C: External Stakeholders (MVP: SIMULATED)"]
        Vet["Veterinarians & Paravets"]
        Coop["Dairy Cooperatives (Dashboard & Map)"]
        Insurer["Livestock Insurers"]
        SMS["SMS / WhatsApp Gateway"]
        JanAI["JanAI Cafe Onboarding"]
    end

    UI --> Voice
    UI --> IDModel
    UI --> Rules
    UI --> LocalDB
    UI --> Queue
    Conn --> Queue
    Conn <-->|"Sync when online"| API
    Queue -->|"Queued actions"| API
    API --> Agent
    API --> RAG
    API <--> DB
    Agent <--> DB
    Agent -->|"SIMULATED"| Vet
    Agent -->|"SIMULATED"| Insurer
    Agent -->|"SIMULATED"| SMS
    DB --> Coop
    JanAI -.->|"Assisted onboarding"| UI
```

---

## 4. Offline-First Data Flow & Failure Handling

### 4.1 Complete Offline-to-Online Lifecycle
1. **Open PWA:** Farmer opens the installed PashuMitra PWA.
2. **Load Local State:** Application immediately hydrates animal profiles, vaccination schedules, and active cases from local browser storage.
3. **Offline Action:** Farmer performs an action (e.g., enrols an animal, logs symptoms, or requests vet help) without internet.
4. **Local Save:** The mutation is written optimistically to local storage so the UI reflects the change immediately.
5. **Queue Addition:** An immutable action record (with a client-generated idempotency key and timestamp) is appended to the persistent offline action queue.
6. **Pending Indicator:** The connectivity/sync indicator visibly shows pending synchronisation count.
7. **Connectivity Returns:** The connectivity monitor detects network restoration and triggers the sync service.
8. **Upload Queue:** The sync service transmits queued actions in causal order to the backend sync endpoint.
9. **Server Validation & Processing:** The backend validates payloads, checks idempotency keys, updates PostgreSQL/PostGIS, and triggers any required agent workflows.
10. **State Reconciliation:** The client receives server acknowledgements and authoritative records, removes synced items from the queue, and updates local state.

### 4.2 Offline-First Data Flow Diagram

```mermaid
sequenceDiagram
    participant F as Farmer (PWA UI)
    participant L as Local Storage
    participant Q as Offline Queue
    participant C as Connectivity Monitor
    participant B as Backend Sync API
    participant DB as PostgreSQL + PostGIS

    F->>L: 1-2. Open PWA & load local animal records
    F->>L: 3-4. Perform action offline (save optimistically)
    F->>Q: 5. Enqueue action with idempotency key
    Q-->>F: 6. Show "Pending Sync" indicator
    C->>Q: 7. Connectivity restored
    Q->>B: 8. Send queued actions
    B->>DB: 9. Validate, deduplicate & persist
    DB-->>B: Authoritative state
    B-->>Q: 10. Ack + reconciled records
    Q->>L: Update local state & clear synced items
```

### 4.3 Failure Scenarios & Consistency Guarantees

| Failure Scenario | Expected System Behaviour |
| :--- | :--- |
| **Internet disconnects during sync** | Unacknowledged actions remain in the persistent queue; partially acknowledged batches are marked synced so only remaining items retry. |
| **Same action is retried** | Every queued action carries a unique client-generated `idempotency_key` (UUID). The backend deduplicates on this key and returns the prior result without re-executing side effects. |
| **Duplicate submissions** | Prevented at both UI (debouncing/pending state) and backend (idempotency table / unique constraint on action ID). |
| **Server rejects invalid data** | Validation errors (`4xx`) move the item from `pending` to `failed_validation` (dead-letter state) with a clear user-facing error, preventing infinite retry loops while preserving other queued items. |
| **Sync partially succeeds** | Sync processes items sequentially or reports per-item status (`succeeded` vs `failed`). Succeeded items are removed; failed transient items (`5xx`/timeout) stay queued with exponential backoff. |
| **App closed & reopened while pending** | Both local records and the offline queue reside in persistent browser storage (IndexedDB), so pending actions survive tab closes, reloads, and device restarts. |

---

## 5. Agent Architecture

PashuMitra's agent follows a stateful five-phase loop: **Understand → Plan → Act → Check → Continue**.

### 5.1 Phase Responsibilities
- **UNDERSTAND:** Capture reported symptoms (voice/text), animal identity, vaccination/breeding history, and current GPS/village context.
- **PLAN:** Evaluate deterministic emergency red-flag rules first; decide next steps (guideline Q&A, vet/paravet lookup, case summary preparation, or insurance claim draft).
- **ACT:** Execute bounded tools—PostGIS nearest-vet search, case summary generation, `SIMULATED` SMS/vet dispatch, or claim drafting. Gated actions pause for explicit family approval.
- **CHECK:** Monitor action outcomes, including whether the contacted veterinarian or paravet has acknowledged/responded within the timeout window.
- **CONTINUE:** Update case memory, retry or escalate to the next nearest vet on no-response, adapt the plan on new symptoms, or close the case once resolved.

### 5.2 Agent State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> UNDERSTAND: New symptom / user request
    UNDERSTAND --> PLAN: Context & animal history loaded

    PLAN --> APPROVAL_GATE: Action involves money, legal, or personal data
    PLAN --> ACT: Non-gated action / emergency vet lookup

    APPROVAL_GATE --> ACT: Explicit family approval granted
    APPROVAL_GATE --> CONTINUE: Approval denied / cancelled

    ACT --> CHECK: Tool executed (e.g., SIMULATED vet alert)
    CHECK --> CONTINUE: Response received OR timeout/failure

    CONTINUE --> PLAN: Retry next vet / adapt plan
    CONTINUE --> [*]: Case resolved or closed
```

### 5.3 Memory, Retry, and Safety Boundaries
- **Case Memory & Action History:** Every animal maintains an append-only action history (symptoms, triage flags, vets contacted, approval decisions, outcomes) stored in PostgreSQL and cached locally.
- **Vet No-Response Retry:** If a contacted vet does not respond within the configured window (simulated in MVP), `CHECK` transitions to `CONTINUE` → `PLAN` to select the next nearest available vet/paravet from PostGIS and log the retry.
- **Non-Negotiable Safety Rules:**
  1. **No Diagnosis or Prescriptions:** The agent must **never** diagnose diseases or prescribe medication/dosages.
  2. **Mandatory Emergency Escalation:** Any triggered emergency red-flag rule must immediately escalate to veterinary contact.
  3. **Non-Bypassable Family Approval Gate:** Actions involving **money**, **legal commitments** (e.g., insurance claim submission), or **personal data sharing** must pause at `APPROVAL_GATE` and require explicit family confirmation. The agent cannot bypass this gate programmatically.
  4. **Grounded RAG:** General guidance must cite retrieved veterinary guidelines and refuse out-of-scope queries.

---

## 6. Database and Geospatial Responsibilities

- **PostgreSQL** serves as the relational source of truth for:
  - Farmers, animals, muzzle embeddings metadata, and ear-tag IDs.
  - Vaccination schedules, breeding events, and triage logs.
  - Agent cases, state transitions, action histories, and immutable approval audit records.
  - Idempotency keys for offline sync deduplication.
- **PostGIS** extends PostgreSQL for spatial workloads:
  - Indexing farmer/animal, paravet, and veterinarian coordinates (`GEOGRAPHY(Point, 4326)`).
  - Nearest-neighbour (`ST_DWithin` / `ST_Distance`) queries to rank nearby vets and paravets during `ACT`.
  - Spatial aggregation for cooperative outbreak maps and regional vaccination coverage.

---

## 7. Person A, B, and C Integration Boundaries

> [!NOTE]
> Exact JSON field names, TypeScript/Pydantic schemas, and endpoint URLs are **PENDING TEAM AGREEMENT** (to be finalized in `docs/06-shared-data-schemas.md`).

### 7.1 Module Integration Diagram

```mermaid
flowchart LR
    subgraph B["Person B: Animal ID & Voice"]
        B1["Muzzle / Face Capture & Embedding"]
        B2["Cosine Similarity & Low-Conf Prompt"]
        B3["Manual Tag-ID Entry"]
        B4["Voice Input (STT) & Spoken Alerts (TTS)"]
    end

    subgraph A["Person A: App & Agent"]
        A1["PWA Shell & Connectivity"]
        A2["Offline Storage & Sync Queue"]
        A3["Approval Screen & Case Summary"]
        A4["Agent State Machine & Vet Retry"]
        A5["PostgreSQL + PostGIS & Simulated SMS/Vet"]
        A6["Paravet Batch-Sync Mode"]
    end

    subgraph C["Person C: Triage, Q&A & Evaluation"]
        C1["Emergency Checklist & Red-Flag Rules"]
        C2["RAG Engine (Citations & Refusals)"]
        C3["Vaccination Reminders"]
        C4["Coop Dashboard, Map & Claim Draft"]
        C5["Scripted Scenarios & Eval Metrics"]
    end

    B1 --> B2 -->|"Animal ID / Match Confidence / New Enrolment"| A2
    B3 -->|"Tag ID"| A2
    B4 -->|"Transcribed Query / Symptom Text"| A1
    A1 -->|"Alert Text to Speak"| B4

    A1 -->|"Symptoms + Animal Context"| C1
    C1 -->|"Red-Flag Boolean + Triage Level"| A4
    A1 -->|"User Question + Animal Context"| C2
    C2 -->|"Cited Answer / Refusal"| A1
    A5 -->|"Animal & Geo Data"| C4
    C4 -->|"Drafted Claim Payload"| A3
    C3 -->|"Due Reminders"| A1
    C5 -.->|"Evaluates"| A4
    C5 -.->|"Evaluates"| C2
```

### 7.2 Interface Ownership & Data Exchange Summary

| Boundary | Owner | Required Inputs | Expected Outputs | Contract Status |
| :--- | :--- | :--- | :--- | :--- |
| **Animal Identification & Enrolment** | Person B (produces) → Person A (stores/syncs) | Muzzle/face image(s), optional manual tag ID | Animal match ID, confidence score, low-confidence confirmation flag, or new enrolment record | Pending team agreement |
| **Voice I/O (STT / TTS)** | Person B (interface) ↔ Person A (PWA shell) | Audio stream (STT) or response/alert text (TTS) | Transcribed local-language text; spoken audio playback | Pending team agreement |
| **Emergency Triage & Red Flags** | Person C (rules) ↔ Person A (PWA & Agent) | Structured/transcribed symptoms + animal context | Emergency boolean, triggered red-flag reasons, recommended escalation level | Pending team agreement |
| **RAG Q&A** | Person C (RAG service) ↔ Person A (API & UI) | User query, animal species/history context | Grounded answer with citations, or explicit out-of-scope refusal | Pending team agreement |
| **Case Summary, Vet Search & Retry** | Person A (Backend & Agent) | Animal ID, triage result, GPS location, farmer approval | Case summary, PostGIS vet list, `SIMULATED` dispatch/retry status | Pending team agreement |
| **Insurance Claim Draft & Approval** | Person C (drafting) → Person A (approval gate) | Case summary, animal ID, incident details | Draft claim payload → gated behind Person A's non-bypassable family approval screen | Pending team agreement |
| **Coop Dashboard & Outbreak Map** | Person A (PostGIS data) → Person C (dashboard/map UI) | Aggregated geo-tagged cases & vaccination records | Spatial counts, outbreak clusters, cooperative metrics | Pending team agreement |

---

## 8. Technology Decisions

### 8.1 Source-Specified Technologies
These choices come directly from the PashuMitra project proposal:
- **Backend Language & AI:** Python (3.11) for backend services, ML models, RAG, and agent orchestration.
- **On-Device Vision:** Pretrained vision model, fine-tuned and quantised for browser/phone execution.
- **Database & Geospatial:** PostgreSQL + PostGIS.
- **Frontend Delivery:** Installable Progressive Web App (PWA) with voice-first UX.
- **Speech-to-Text:** Existing speech-to-text service supporting the target local language.

### 8.2 Proposed Implementation Choices (`PROPOSED — PENDING TEAM APPROVAL`)

| Area | Proposed Choice | Trade-offs & Rationale |
| :--- | :--- | :--- |
| **Frontend Framework** | React + Vite + TypeScript (with `vite-plugin-pwa`) | Fast build, strong PWA/Workbox support, type safety for shared contracts; alternative (vanilla JS/Next.js) either lacks structure or adds SSR complexity unneeded for offline-first PWA. |
| **Backend Web Framework** | FastAPI (Python 3.11) | Async support, automatic OpenAPI docs, Pydantic validation, clean fit for Python RAG/agent stack; alternative (Flask/Django) has weaker async or heavier ORM overhead. |
| **Local Browser Storage** | IndexedDB (via `idb` or `Dexie.js`) | Supports structured queries, binary photo blobs, and large quotas offline; `localStorage` is synchronous and too small (~5 MB). |
| **Sync Protocol** | REST over HTTPS with idempotency keys & batch outbox endpoint | Simple to debug, works cleanly with Background Sync / manual retry, avoids WebSocket complexity on flaky rural 2G/3G networks. |
| **Agent Orchestration** | Explicit Python state machine (e.g., typed state/transition runner or LangGraph) | Deterministic state transitions (`Understand → Plan → Act → Check → Continue`), easy to enforce non-bypassable approval gates and test with Person C's scripted scenarios. |

---

## 9. Assumptions, Risks & Unresolved Questions

### Assumptions
- Farmers may have intermittent or zero connectivity at the point of care; all core READ and capture flows must succeed locally first.
- Hackathon MVP will simulate external SMS, vet response, and insurer APIs with clear `SIMULATED` labelling.
- Reference project documents (Project Idea, 5-Day Execution Plan, Team Lakshya workflow) were not stored as files in the repository root and were referenced from the provided task specification.

### Risks & Unresolved Questions
1. **Shared Schema Agreement:** Person A, B, and C must freeze `docs/06-shared-data-schemas.md` early so parallel development does not diverge.
2. **Browser Model Size & Memory:** Quantised muzzle model size must remain small enough for offline caching and low-end mobile RAM.
3. **Sync Conflict Policy:** Need team agreement on conflict resolution (e.g., last-write-wins vs. server-merge for paravet batch sync vs. farmer edits).
4. **STT Offline vs. Online Behaviour:** Clarify whether local-language STT requires connectivity (falling back to rule-based tap/checklist offline) or uses an on-device engine.

---

## 10. References
- `README.md` — Project entrypoint and contributor instructions.
- `log.txt` — Master project log (Task 1 & Task 2 history).
- `docs/02-repository-structure.md` — Proposed repository and documentation structure.
- PashuMitra Project Idea Document (TECH4BHARAT 2026, Problem 6.2) — *referenced via task brief*.
- PashuMitra 5-Day Team Execution Plan — *referenced via task brief*.
- Team Lakshya PashuMitra Solution & Agent Workflow Document — *referenced via task brief*.
