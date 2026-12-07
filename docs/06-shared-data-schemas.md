# PashuMitra — Shared Data Schemas (Draft for Team Agreement)

> **Status:** **DRAFT — PENDING TEAM AGREEMENT**  
> **Scope:** Day 1 Milestone — Shared Data Contracts for **Animal**, **Case**, **Queue Item**, and **Vet**  
> **Prepared by:** Person A (App & Agent)  
> **Approvals Required:** Person A, Person B (Animal ID & Voice), Person C (Triage, Q&A & Evaluation)  
>
> *Note: Persons B and C have **not** yet reviewed or approved this draft. Do not treat these schemas as final or frozen.*

---

## 1. Cross-Cutting Contract Rules

| Rule Area | Proposed Convention | Unresolved Choices (Pending Agreement) |
| :--- | :--- | :--- |
| **Unique Identifiers** | Client-generated UUID v4 strings (`"550e8400-e29b-41d4-a716-446655440000"`) so offline-created records can be referenced before reaching the server. | Confirm whether server uses the client UUID directly as primary key or maintains a separate server ID + `client_id` mapping. |
| **Date & Time** | ISO 8601 UTC timestamps (`YYYY-MM-DDTHH:mm:ssZ`), e.g. `"2026-12-07T09:00:00Z"`. | Confirm whether client also stores local timezone offset for display/reminders. |
| **Null vs. Missing** | Use explicit `null` for known-empty optional fields (e.g., `gov_tag_id: null`) and omit fields only when not applicable. | Confirm strict JSON serialization policy across Pydantic (Python) and TypeScript. |
| **Entity References** | Reference related entities by their UUID string (`animal_id`, `case_id`, `vet_id`). | Confirm whether sync payloads carry full nested objects or flat IDs. |
| **Schema Versioning** | Include an integer `schema_version` (starting at `1`) on synced envelopes/records. | Confirm whether versioning lives per-record or only on the sync batch envelope. |
| **Validation & Errors** | Client validates required fields locally; server returns structured per-item validation errors (`code`, `field`, `message`) so invalid items enter `failed_validation` rather than retrying infinitely. | Confirm exact error code enum across Person A, B, and C. |

---

## 2. Entity 1: `Animal`

### Purpose
Represents an individual livestock animal owned by a farmer/household, linking its identity (muzzle/face match or manual ear-tag ID) with basic metadata and health/vaccination history references.

### Proposed Fields

| Field | Type | Req / Opt | MVP Essential? | Meaning | Example | Producer → Consumer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `animal_id` | `string (UUID)` | Required | Yes | Unique animal identifier | `"a1b2c3d4-..."` | Person A / B → All |
| `household_id` | `string (UUID)` | Required | Yes | Owning farmer/household identifier | `"h9f8e7d6-..."` | Person A → Person A, C |
| `species` | `string (enum)` | Required | Yes | Animal species (`cattle`, `buffalo`, `goat`, `sheep`, `other`) | `"cattle"` | Person A / B → Person C |
| `name_or_label` | `string` | Optional | Yes | Farmer's nickname/label for the animal | `"Gauri"` | Person A → All |
| `gov_tag_id` | `string \| null` | Optional | Yes | Government ear-tag ID (manual entry or lookup) | `"IN-123456789012"` | Person B / A → Person A, C |
| `id_method` | `string (enum)` | Required | Yes | How animal was identified (`muzzle_match`, `manual_tag`, `new_enrolment`) | `"muzzle_match"` | Person B → Person A |
| `id_confidence` | `number \| null` | Optional | Yes | Cosine similarity / match confidence (`0.0`–`1.0`) from Person B | `0.87` | Person B → Person A |
| `needs_user_confirmation` | `boolean` | Required | Yes | `true` when confidence is below threshold and farmer must confirm | `false` | Person B → Person A |
| `muzzle_embedding_ref` | `string \| null` | Optional | Pending | Reference/key to local or synced muzzle embedding *(storage location pending)* | `"emb-local-001"` | Person B → Person A/B |
| `vaccination_record_ids` | `string[]` | Optional | Yes | References to vaccination/breeding schedule entries | `["vac-001"]` | Person A / C → Person A, C |
| `created_at` | `string (ISO 8601)` | Required | Yes | Creation timestamp (UTC) | `"2026-12-07T08:30:00Z"` | Person A → Person A |
| `updated_at` | `string (ISO 8601)` | Required | Yes | Last update timestamp (UTC) | `"2026-12-07T08:30:00Z"` | Person A → Person A |

### Identifier, Relationship & Validation Notes
- **Relationships:** Referenced by `Case.animal_id`; links to vaccination/breeding records via IDs.
- **Validation:** `species` must be in allowed enum; `id_confidence` (if present) must be between `0.0` and `1.0`.
- **Pending Decision (Embeddings):** Whether raw muzzle/face embeddings stay strictly in local IndexedDB (Person B/A) or also sync to PostgreSQL is **PENDING TEAM AGREEMENT**.

---

## 3. Entity 2: `Case`

### Purpose
Tracks a livestock health concern for an `Animal`, cleanly separating **farmer-reported observations** from **Person C's rule/RAG outputs** and **Person A's vet coordination & approval state**.

> [!IMPORTANT]
> **Safety Boundary:** `Case` intentionally contains **NO diagnosis** and **NO prescription/dosage** fields. The system is not authorized to diagnose or prescribe.

### Proposed Fields

| Field | Type | Req / Opt | MVP Essential? | Meaning | Example | Producer → Consumer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `case_id` | `string (UUID)` | Required | Yes | Unique case identifier | `"c1d2e3f4-..."` | Person A → All |
| `animal_id` | `string (UUID)` | Required | Yes | Linked `Animal` identifier | `"a1b2c3d4-..."` | Person A → Person A, C |
| `status` | `string (enum)` | Required | Yes | Case lifecycle (`open`, `triage_complete`, `awaiting_approval`, `vet_contacted`, `escalated_retry`, `resolved`, `closed`) | `"triage_complete"` | Person A → All |
| `farmer_observations` | `string` | Required | Yes | Raw farmer-reported symptoms/notes (voice transcript or text) | `"Not eating since morning, high fever"` | Person B (STT) / A → Person C, A |
| `observed_red_flags` | `string[]` | Optional | Yes | Structured checklist items reported by farmer | `["refusing_feed", "lethargy"]` | Person A / C → Person C, A |
| `triage_urgency` | `string (enum) \| null` | Optional | Yes | Person C rule output (`emergency`, `urgent`, `routine`, `out_of_scope`) | `"emergency"` | Person C → Person A |
| `triage_escalation_required` | `boolean` | Required | Yes | `true` if emergency red-flag rules mandate vet escalation | `true` | Person C → Person A |
| `rag_guidance_text` | `string \| null` | Optional | Yes | Grounded non-diagnostic guidance or refusal message | `"Seek immediate vet care..."` | Person C → Person A |
| `rag_citations` | `string[]` | Optional | Yes | Guideline source citations supporting `rag_guidance_text` | `["ICAR-Triage-v1 §3.2"]` | Person C → Person A |
| `rag_refusal_reason` | `string \| null` | Optional | Yes | Reason if query was refused as out-of-scope | `null` | Person C → Person A, Eval |
| `case_summary` | `string \| null` | Optional | Yes | Agent-prepared summary for vet/paravet handoff | `"Cattle 'Gauri'..."` | Person A → Vet (SIMULATED) |
| `assigned_vet_id` | `string (UUID) \| null` | Optional | Yes | Currently contacted `Vet` ID | `"v1112223-..."` | Person A → Person A |
| `family_approval_status` | `string (enum)` | Required | Yes | Gate for money/legal/personal data (`not_required`, `pending`, `approved`, `denied`) | `"pending"` | Person A → Person A |
| `family_approval_at` | `string (ISO 8601) \| null` | Optional | Yes | Timestamp of explicit family approval/denial | `null` | Person A → Person A |
| `action_history` | `object[]` | Required | Yes | Append-only log of agent steps (`phase`, `action`, `outcome`, `timestamp`, `is_simulated`) | `[{"phase": "ACT", ...}]` | Person A → Person A, C |
| `latitude` / `longitude` | `number \| null` | Optional | Yes | Case location for PostGIS nearest-vet lookup & outbreak map | `12.9716` / `77.5946` | Person A → Person A, C |
| `created_at` | `string (ISO 8601)` | Required | Yes | Case creation timestamp (UTC) | `"2026-12-07T09:00:00Z"` | Person A → All |
| `updated_at` | `string (ISO 8601)` | Required | Yes | Last update timestamp (UTC) | `"2026-12-07T09:05:00Z"` | Person A → All |

### Validation & Transition Notes
- **Separation of Concerns:** `farmer_observations` holds user input; `triage_urgency`, `triage_escalation_required`, `rag_guidance_text`, `rag_citations`, and `rag_refusal_reason` hold Person C's safety/RAG outputs.
- **Approval Gate:** Any transition that submits personal data externally or drafts/submits an insurance claim requires `family_approval_status === "approved"`.

---

## 4. Entity 3: `Queue Item`

### Purpose
Represents an offline user/paravet mutation stored locally on the device and synchronized to the backend once connectivity returns, ensuring idempotency and resilience to mid-sync disconnects.

### Proposed Fields

| Field | Type | Req / Opt | MVP Essential? | Meaning | Example | Producer → Consumer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `queue_item_id` | `string (UUID)` | Required | Yes | Unique local queue entry ID | `"q9988776-..."` | Person A → Person A |
| `idempotency_key` | `string (UUID)` | Required | Yes | Client-generated key used by backend to prevent duplicate processing on retry | `"idem-112233-..."` | Person A (client) → Person A (server) |
| `action_type` | `string (enum)` | Required | Yes | Operation type (`create_animal`, `update_animal`, `create_case`, `record_approval`, `paravet_batch_sync`) | `"create_case"` | Person A → Person A |
| `entity_type` | `string (enum)` | Required | Yes | Target entity (`animal`, `case`, `approval`, `batch`) | `"case"` | Person A → Person A |
| `entity_id` | `string (UUID)` | Required | Yes | Target entity UUID (`animal_id` or `case_id`) | `"c1d2e3f4-..."` | Person A → Person A |
| `payload` | `object` | Required | Yes | Serialized mutation payload matching target entity draft | `{"animal_id": "..."}` | Person A → Person A |
| `sync_status` | `string (enum)` | Required | Yes | Queue state (`pending`, `syncing`, `synced`, `failed_retryable`, `failed_validation`) | `"pending"` | Person A → Person A |
| `retry_count` | `integer` | Required | Yes | Number of sync attempts made | `0` | Person A → Person A |
| `last_error` | `string \| null` | Optional | Yes | Error message from most recent failed attempt | `null` | Person A → Person A |
| `created_at` | `string (ISO 8601)` | Required | Yes | Local creation timestamp (UTC) | `"2026-12-07T09:01:00Z"` | Person A → Person A |
| `last_attempt_at` | `string (ISO 8601) \| null` | Optional | Yes | Timestamp of last sync attempt (UTC) | `null` | Person A → Person A |

### Disconnect & Retry Notes
- If connectivity drops mid-sync while `sync_status === "syncing"`, items not acknowledged by the server revert to `pending` / `failed_retryable` on next sync pass and resend with the **same** `idempotency_key`.
- `4xx` server validation errors transition the item to `failed_validation` so it does not block subsequent queued items.

---

## 5. Entity 4: `Vet`

### Purpose
Represents a veterinarian or paravet available for PostGIS nearest-neighbour lookup, case coordination, and MVP-simulated outreach.

> [!NOTE]
> All sample values below are **fictional**; no real vet records or contact details are included.

### Proposed Fields

| Field | Type | Req / Opt | MVP Essential? | Meaning | Example | Producer → Consumer |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `vet_id` | `string (UUID)` | Required | Yes | Unique vet/paravet identifier | `"v1112223-..."` | Person A → Person A |
| `name` | `string` | Required | Yes | Display name (fictional in MVP) | `"Dr. Demo Vet (SIMULATED)"` | Person A → Person A |
| `role` | `string (enum)` | Required | Yes | Provider type (`veterinarian`, `paravet`) | `"veterinarian"` | Person A → Person A |
| `contact_phone` | `string` | Required | Yes | Contact number (simulated placeholder in MVP) | `"+91-00000-00000"` | Person A → Person A |
| `latitude` | `number` | Required | Yes | Latitude (WGS84) for PostGIS `GEOGRAPHY(Point, 4326)` | `12.9750` | Person A → Person A |
| `longitude` | `number` | Required | Yes | Longitude (WGS84) for PostGIS `GEOGRAPHY(Point, 4326)` | `77.5900` | Person A → Person A |
| `service_area_label` | `string` | Optional | Yes | Village/block/taluk label | `"Demo Block A"` | Person A → Person A |
| `is_available` | `boolean` | Required | Yes | Current availability flag for routing/retry | `true` | Person A → Person A |
| `is_simulated` | `boolean` | Required | Yes | Explicitly marks simulated MVP vet records (`true` in MVP) | `true` | Person A → Person A, UI |

---

## 6. Person A / B / C Integration Mapping

| Integration Area | Producer | Consumer | Key Fields Exchanged | Notes / Boundaries |
| :--- | :--- | :--- | :--- | :--- |
| **Animal ID & Low-Confidence Check** | Person B | Person A | `animal_id`, `id_method`, `id_confidence`, `needs_user_confirmation`, `muzzle_embedding_ref` | If `needs_user_confirmation` is `true`, Person A prompts farmer to confirm or fall back to `manual_tag`. |
| **Manual Tag-ID Fallback** | Person B / A | Person A, C | `gov_tag_id`, `id_method: "manual_tag"` | Used when photo ID is unavailable or low-confidence. |
| **Voice Input (STT) & Alerts (TTS)** | Person B | Person A | `farmer_observations` (text), alert strings | Person B transcribes speech into text; Person A passes alert text back for spoken output. |
| **Emergency Red Flags & Triage** | Person C | Person A | `observed_red_flags`, `triage_urgency`, `triage_escalation_required` | `triage_escalation_required: true` forces immediate vet lookup in Person A's agent `PLAN`/`ACT`. |
| **RAG Citations & Refusals** | Person C | Person A | `rag_guidance_text`, `rag_citations`, `rag_refusal_reason` | Displayed in UI with citations; out-of-scope queries return `rag_refusal_reason` without diagnosis/prescription. |
| **Family Approval Gate** | Person A | Person A, C | `family_approval_status`, `family_approval_at` | Blocks external personal-data sharing or Person C's insurance claim submission until `"approved"`. |
| **Offline Queue & Sync** | Person A (PWA) | Person A (Backend) | `Queue Item` (`idempotency_key`, `action_type`, `payload`) | Owned end-to-end by Person A; reconciles `Animal` and `Case` records on reconnect. |

---

## 7. Illustrative JSON Examples (NOT Approved Production Contracts)

> **Disclaimer:** These examples are **illustrative only** and use fictional data. Fields marked `_pending` or noted in Section 1–5 await team agreement.

### `Animal` (Illustrative)
```json
{
  "animal_id": "a1b2c3d4-1111-4000-8000-000000000001",
  "household_id": "h9f8e7d6-2222-4000-8000-000000000002",
  "species": "cattle",
  "name_or_label": "Gauri",
  "gov_tag_id": "IN-000000000001",
  "id_method": "muzzle_match",
  "id_confidence": 0.87,
  "needs_user_confirmation": false,
  "muzzle_embedding_ref": "PENDING_STORAGE_DECISION",
  "vaccination_record_ids": ["vac-demo-001"],
  "created_at": "2026-12-07T08:30:00Z",
  "updated_at": "2026-12-07T08:30:00Z"
}
```

### `Case` (Illustrative)
```json
{
  "case_id": "c1d2e3f4-3333-4000-8000-000000000003",
  "animal_id": "a1b2c3d4-1111-4000-8000-000000000001",
  "status": "triage_complete",
  "farmer_observations": "Animal is refusing feed since morning and appears weak.",
  "observed_red_flags": ["refusing_feed"],
  "triage_urgency": "emergency",
  "triage_escalation_required": true,
  "rag_guidance_text": "Red-flag signs detected. Contact a veterinarian promptly; do not administer unprescribed medicine.",
  "rag_citations": ["Demo-Guideline-v1 §2.1"],
  "rag_refusal_reason": null,
  "case_summary": "Cattle (Gauri): refusing feed, emergency triage flagged.",
  "assigned_vet_id": "v1112223-4444-4000-8000-000000000004",
  "family_approval_status": "pending",
  "family_approval_at": null,
  "action_history": [
    {
      "phase": "UNDERSTAND",
      "action": "capture_symptoms",
      "outcome": "recorded",
      "timestamp": "2026-12-07T09:00:00Z",
      "is_simulated": false
    }
  ],
  "latitude": 12.9716,
  "longitude": 77.5946,
  "created_at": "2026-12-07T09:00:00Z",
  "updated_at": "2026-12-07T09:02:00Z"
}
```

### `Queue Item` (Illustrative)
```json
{
  "queue_item_id": "q9988776-5555-4000-8000-000000000005",
  "idempotency_key": "idem-6666-4000-8000-000000000006",
  "action_type": "create_case",
  "entity_type": "case",
  "entity_id": "c1d2e3f4-3333-4000-8000-000000000003",
  "payload": {
    "animal_id": "a1b2c3d4-1111-4000-8000-000000000001",
    "farmer_observations": "Animal is refusing feed since morning."
  },
  "sync_status": "pending",
  "retry_count": 0,
  "last_error": null,
  "created_at": "2026-12-07T09:01:00Z",
  "last_attempt_at": null
}
```

### `Vet` (Illustrative — SIMULATED)
```json
{
  "vet_id": "v1112223-4444-4000-8000-000000000004",
  "name": "Dr. Demo Vet (SIMULATED)",
  "role": "veterinarian",
  "contact_phone": "+91-00000-00000",
  "latitude": 12.975,
  "longitude": 77.59,
  "service_area_label": "Demo Block A",
  "is_available": true,
  "is_simulated": true
}
```

---

## 8. Team Review & Approval Checklist

### Person B (Animal ID & Voice) — Fields to Confirm
- [ ] Confirm `Animal.id_method`, `id_confidence`, and `needs_user_confirmation` threshold semantics.
- [ ] Confirm `Animal.gov_tag_id` manual fallback format and optionality.
- [ ] Decide where muzzle/face embeddings live (`muzzle_embedding_ref` local-only vs. synced to backend).
- [ ] Confirm STT output format feeding `Case.farmer_observations`.

### Person C (Triage, Q&A & Evaluation) — Fields to Confirm
- [ ] Confirm `Case.observed_red_flags`, `triage_urgency` enum, and `triage_escalation_required` contract.
- [ ] Confirm `Case.rag_guidance_text`, `rag_citations`, and `rag_refusal_reason` structure.
- [ ] Confirm `Animal.vaccination_record_ids` / reminder linkage needs.
- [ ] Confirm evaluation metrics fields needed from `Case.action_history`.

### Person A (App & Agent) — Fields to Confirm
- [ ] Confirm `Queue Item` lifecycle states (`pending`, `syncing`, `synced`, `failed_retryable`, `failed_validation`) and `idempotency_key` handling.
- [ ] Confirm `Case.family_approval_status` gate states and `action_history` structure.
- [ ] Confirm `Vet` PostGIS coordinate fields and `is_simulated` flag.

### Joint Cross-Team Decisions (All Must Agree)
- [ ] Primary key strategy (client UUID v4 vs. `client_id` + server ID).
- [ ] Strict `null` vs. omitted-key serialization rule.
- [ ] `schema_version` placement (per-record vs. sync envelope).
- [ ] Finalize and freeze `docs/06-shared-data-schemas.md` (`ADR-012`).
