# PashuMitra — Shared Integration Agreement (Draft)

> **Status:** **DRAFT — PENDING TEAM AGREEMENT**  
> **Participants:** Person A (App & Agent), Person B (Animal ID & Voice), Person C (Triage, Q&A & Evaluation)  
> **Schema Baseline:** [`docs/06-shared-data-schemas.md`](../06-shared-data-schemas.md) (remains **DRAFT** until joint sign-off)

---

## 1. Team Responsibilities & Boundaries

| Member | Owns | Does Not Own |
| :--- | :--- | :--- |
| **Person A (App & Agent)** | PWA shell, connectivity indicator, IndexedDB (`Dexie.js` proposed), offline queue & REST sync, FastAPI backend, PostgreSQL + PostGIS, agent state machine (`Understand → Plan → Act → Check → Continue`), family approval gate, `SIMULATED` vet/SMS dispatch & retry, paravet batch-sync | Vision model training/quantisation, STT/TTS provider selection, emergency medical rules, RAG corpus/prompts |
| **Person B (Animal ID & Voice)** | Muzzle/face image collection, embedding model & quantisation, browser inference, cosine similarity, new-animal enrolment, low-confidence flag, manual tag-ID fallback, STT input & TTS alerts | IndexedDB schema, sync queue, backend database, triage rules, agent workflow |
| **Person C (Triage, Q&A & Eval)** | Emergency checklist & red-flag rules, RAG Q&A with citations & refusals, vaccination/breeding reminders, cooperative dashboard & map UI, insurance claim draft payload, scripted eval scenarios & metrics | PWA shell/offline queue, PostGIS setup, family approval enforcement, simulated SMS/vet retry |

---

## 2. Module Inputs, Outputs & Shared Entity References

All cross-module exchanges anchor on the four draft entities in [`docs/06-shared-data-schemas.md`](../06-shared-data-schemas.md):
- **`Animal` (`animal_id`):** Created/updated via Person A's PWA; populated with Person B's identification fields (`id_method`, `id_confidence`, `needs_user_confirmation`, `gov_tag_id`, `muzzle_embedding_ref`); read by Person C for species/vaccination context.
- **`Case` (`case_id` → `animal_id`):** Created by Person A; receives STT `farmer_observations` (Person B) and `observed_red_flags` / `triage_urgency` / `triage_escalation_required` / `rag_*` fields (Person C); managed through Person A's agent `action_history` and `family_approval_status`.
- **`Queue Item` & `Vet`:** Owned internally by Person A (`Vet` is `is_simulated: true` in MVP).

---

## 3. Error & Unavailable-Module Behaviour

To ensure Person A's app remains usable offline and resilient to partial team integration:
1. **Person B Model / STT Unavailable:** Modules must return a structured unavailable/error status (never throw unhandled exceptions or guess an identity). Person A's UI falls back to `manual_tag` entry and tap-based symptom selection.
2. **Person C RAG Unavailable Offline:** Local deterministic red-flag checklist still runs; RAG Q&A returns an explicit offline/unavailable notice rather than ungrounded text.
3. **Uncertain Animal Match:** Person B sets `needs_user_confirmation: true`; Person A's UI blocks automatic assignment until the farmer confirms or enters a tag ID.
4. **Safety & Approval Gates:** Person A's agent enforces `triage_escalation_required` and `family_approval_status === "approved"` regardless of upstream inputs.

---

## 4. Provisional Fields, Versioning & Change Control

- **Provisional Fields:** While `docs/06-shared-data-schemas.md` is in `DRAFT`, Person A will code against typed TypeScript/Python adapter interfaces so field renames or enum adjustments require minimal refactoring.
- **Contract Versioning:** Sync envelopes and shared records carry `schema_version: 1` (subject to `ADR-012` confirmation).
- **Proposing Changes:** Any change to shared fields, enums, or module boundaries must be:
  1. Proposed in `docs/06-shared-data-schemas.md` and `docs/decisions/architecture-decisions.md`.
  2. Reviewed by affected owners (A, B, C) before merging into shared adapters.
  3. Recorded in `log.txt`.

---

## 5. Test Fixtures & Integration Testing Expectations

- **Shared Fixtures:** Maintain small fictional JSON fixtures matching `docs/06-shared-data-schemas.md` (e.g., high-confidence muzzle match, low-confidence match, emergency red-flag case, out-of-scope refusal case, `SIMULATED` vet retry).
- **Integration Testing:**
  - Person A tests offline queue, sync idempotency, PostGIS vet search, and agent approval/retry gates using provisional B/C mock adapters first, then real B/C modules.
  - Person B tests identification accuracy, low-confidence flagging, and fallback behaviour against the `Animal` fixture.
  - Person C tests scripted emergency, citation, and refusal scenarios against the `Case` fixture.

---

## 6. Confirmations Required From Each Team Member

- **Person A Must Confirm:** `Queue Item` & `Vet` fields, `Case.family_approval_status` / `action_history` structure, and adapter interfaces for B and C.
- **Person B Must Confirm:** `Animal` ID fields (`id_method`, `id_confidence`, `needs_user_confirmation`), `gov_tag_id` fallback, `muzzle_embedding_ref` storage, and STT/TTS interface.
- **Person C Must Confirm:** `Case` triage & RAG fields (`triage_urgency`, `triage_escalation_required`, `rag_citations`, `rag_refusal_reason`), vaccination reminder format, and evaluation metrics.
- **Joint Agreement Required:** Primary key strategy, `null` vs. omitted-key rule, `schema_version` placement, and freezing `docs/06-shared-data-schemas.md` (`ADR-012`).
