# Team Handoff: Person C — Triage, RAG Q&A & Reminders

> **Owner:** Person C (Triage, Q&A & Evaluation)  
> **Integrator:** Person A (App & Agent)  
> **Status:** Handoff Specification — Pending Person C Confirmation (`ADR-012` & clinical/RAG rules remain open)

---

## 1. Module Responsibilities

Person C owns the **WATCH** safety, knowledge, and evaluation capabilities:
1. **Rule-Based Emergency Checklist:** Deterministic checklist logic that runs without cloud dependency for rapid emergency screening.
2. **Red-Flag Detection & Urgent Escalation:** Identify emergency warning signs from symptoms/checklist inputs and mandate veterinary escalation.
3. **Triage Urgency Output:** Classify urgency and explain triggered red flags *(exact urgency categories to be documented and justified by Person C)*.
4. **RAG-Based Livestock Guideline Answers:** Answer farmer questions using retrieved veterinary/livestock guidelines.
5. **Citations & Source Matching:** Attach verifiable source citations to every guideline answer.
6. **Out-of-Scope Refusal Behaviour:** Safely refuse unsupported, off-topic, or high-risk requests.
7. **Vaccination & Breeding Reminder Logic:** Generate due/upcoming schedule reminders per animal.
8. **Safety Evaluation & Test Cases:** Maintain scripted test scenarios and evaluation metrics covering triage safety, citation accuracy, and refusals.

> [!CAUTION]
> **Non-Negotiable Safety Boundaries:**
> 1. The application must **never** diagnose diseases or prescribe medication/dosages.
> 2. Emergency warning signs must **always** trigger veterinary escalation.
> 3. Unsupported or out-of-scope questions must be **refused safely** with a clear reason.
> 4. Sensitive actions (money, legal commitments, personal data sharing, insurance claims) require **explicit family approval** before submission.

---

## 2. Conceptual Inputs & Outputs

### 2.1 Emergency Triage & Red-Flag Rules
- **Inputs (from Person A's PWA / Agent `UNDERSTAND`):**
  - `farmer_observations`: Free-text or STT-transcribed symptoms.
  - `observed_red_flags`: Selected emergency checklist items.
  - `Animal` context (`species`, age/lactation if available, vaccination history).
- **Outputs (to Person A's Agent `PLAN` & `Case`):**
  - `triage_urgency`: Urgency category *(exact enum to be confirmed and justified by Person C)*.
  - `triage_escalation_required`: Boolean (`true` forces immediate vet/paravet lookup in Person A's agent).
  - Triggered red-flag explanations for display and spoken alerts.

### 2.2 Guideline RAG Q&A
- **Inputs:** User question + `Animal` context.
- **Outputs:**
  - `rag_guidance_text`: Non-diagnostic, guideline-grounded response (or refusal message).
  - `rag_citations`: List of matched guideline source references.
  - `rag_refusal_reason`: Populated when the query is out-of-scope or requests diagnosis/prescription.

### 2.3 Vaccination & Breeding Reminders
- **Inputs:** `Animal` records (`species`, `vaccination_record_ids`, dates).
- **Outputs:** Due/overdue reminder items for display in the PWA and cooperative dashboard.

---

## 3. Error, Unavailable-Module & Evaluation Expectations

- **Unavailable Cloud / RAG:** If the device is offline and cloud RAG is unreachable, the local rule-based emergency checklist must still operate; RAG Q&A should return a clear offline-unavailable message rather than fabricating an answer.
- **Evaluation Metrics & Test Cases:** Person C will define scripted test scenarios verifying:
  - 100% escalation on emergency red-flag scenarios.
  - Zero diagnostic or prescription statements.
  - Proper citations on in-scope guideline answers and safe refusals on out-of-scope prompts.
- **Decisions Owned by Person C (Pending Justification & Agreement):**
  1. Final urgency level enum and red-flag rule definitions.
  2. Guideline corpus sources and citation format.
  3. Exact refusal taxonomy (`rag_refusal_reason`).
  4. Vaccination/breeding reminder rule intervals.

---

## 4. How Person A Consumes This Module

- **Offline / Local:** Person A's PWA calls Person C's deterministic checklist rules locally during triage.
- **Backend / Agent:** Person A's `Understand → Plan → Act → Check → Continue` state machine calls Person C's triage and RAG services via typed Python adapters, enforcing `triage_escalation_required` and `family_approval_status` gates.
