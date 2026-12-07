# Team Handoff: Person B — Animal Identification & Voice

> **Owner:** Person B (Animal ID & Voice)  
> **Integrator:** Person A (App & Agent)  
> **Status:** Handoff Specification — Pending Person B Confirmation (`ADR-012` & model/threshold choices remain open)

---

## 1. Module Responsibilities

Person B owns the **KNOW** identification and voice interaction capabilities:
1. **Animal Muzzle / Face Identification:** Capture or accept animal muzzle/face photos and match them against enrolled animals using cosine similarity.
2. **Animal Enrolment & Matching:** Enrol new animals when no confident match exists and return an enrolment/match result.
3. **Government Tag-ID Fallback:** Support manual ear-tag ID entry (`gov_tag_id`) when photo identification is unavailable, fails, or is skipped.
4. **Confidence & Low-Confidence Handling:** Return a similarity/confidence score (`0.0`–`1.0`) and flag uncertain matches (`needs_user_confirmation: true`).
5. **Manual Confirmation:** Require explicit farmer confirmation whenever identification is uncertain.
6. **Lightweight On-Device Inference:** Provide a fine-tuned, quantised vision model suitable for browser/phone execution offline where feasible.
7. **Voice Input / Output (STT & TTS):** Integrate local-language speech-to-text (from an existing STT service) and spoken alerts/TTS.

> [!IMPORTANT]
> **Critical Safety Rule:** The system must **never** silently assign an uncertain animal identity. Low-confidence matches must always surface for manual farmer confirmation or tag-ID fallback.

---

## 2. Conceptual Inputs & Outputs

### 2.1 Animal Identification / Enrolment
- **Inputs (from Person A's PWA):**
  - Muzzle or face image(s) (e.g., browser `Blob` / `ImageData` / canvas capture).
  - Optional `household_id` and candidate enrolled animal references.
  - Optional manual `gov_tag_id` and `species` when using fallback or new enrolment.
- **Outputs (to Person A's PWA & Local Storage):**
  - `id_method`: `"muzzle_match"` | `"manual_tag"` | `"new_enrolment"` *(provisional enum in `docs/06-shared-data-schemas.md`)*.
  - `animal_id`: Matched existing ID or newly created ID (only after confirmation/enrolment).
  - `id_confidence`: Numeric score (`0.0`–`1.0`) or `null` for manual tag entry.
  - `needs_user_confirmation`: Boolean indicating whether confidence falls in the uncertain band.
  - `muzzle_embedding_ref`: Reference to local or synced embedding *(storage location pending Person B + A agreement)*.

### 2.2 Voice I/O (STT & TTS)
- **STT Input:** Audio capture from the PWA microphone → **Output:** Transcribed local-language text feeding `Case.farmer_observations`.
- **TTS Input:** Alert or guidance text from Person A/C → **Output:** Spoken audio playback for low-literacy accessibility.

---

## 3. Behaviour Rules & Edge Cases

- **Unknown Animal:** If no enrolled animal meets the match criterion, return `needs_user_confirmation: true` / offer new-animal enrolment rather than guessing an existing animal.
- **Low-Confidence Match:** Present top candidate(s) to the farmer for explicit confirmation (`Yes, this is Gauri` vs. `No, enrol new animal` / `Enter Tag ID`).
- **Manual Fallback:** Farmers must always be able to bypass camera ID and enter `gov_tag_id` or animal name directly.
- **Unavailable Model / Error State:** If the on-device vision model fails to load (e.g., low RAM or missing cache) or STT is unavailable offline, the module must return a structured error/unavailable status so Person A's UI falls back cleanly to manual tag-ID entry and tap-based symptom checklists without crashing.

---

## 4. Performance, Evaluation & Open Person B Decisions

- **Performance Expectations:** Model bundle must be small enough to cache in PWA storage and run inference within acceptable mobile latency on low-end Android phones.
- **Evaluation Expectations:** Person B should document top-1 / top-k accuracy, false-match rate, inference latency, and model size.
- **Decisions Owned by Person B (Pending Evidence & Agreement):**
  1. Specific vision backbone and quantisation format (no model is claimed selected yet).
  2. Exact confidence thresholds for auto-match vs. confirmation vs. unknown (do not invent arbitrary thresholds without validation).
  3. Whether muzzle embeddings live strictly in local IndexedDB or also sync to PostgreSQL.
  4. Specific local-language STT/TTS provider and offline fallback behaviour.

---

## 5. How Person A's Frontend Will Consume This Module

Person A will integrate Person B's module behind a typed adapter interface in `frontend/`:
- **ID Adapter:** `identifyOrEnrolAnimal(imageBlob, options)` returning the provisional `Animal` identification fields.
- **Voice Adapter:** `transcribeAudio()` and `speakText(text)` with availability status so the PWA header/screens degrade gracefully when offline.
