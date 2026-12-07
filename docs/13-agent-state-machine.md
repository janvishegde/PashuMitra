# PashuMitra — Deterministic Agent State Machine (`docs/13-agent-state-machine.md`)

> **Task:** Day 3, Task 1 — Deterministic Agent State Machine Foundation (Person A: App and Agent)  
> **Status:** Implemented and unit-tested (SQLite isolated DB); live PostgreSQL & Person B/C integrations pending.

---

## 1. States & Transition Rules

Defined in `backend/app/agents/state_machine.py` (`AgentState`):

- **`UNDERSTAND`** → `PLAN`, `WAITING_FOR_EXTERNAL_RESPONSE`, `ESCALATED`, `FAILED`
- **`PLAN`** → `WAITING_FOR_APPROVAL`, `ACT`, `WAITING_FOR_EXTERNAL_RESPONSE`, `ESCALATED`, `COMPLETED`, `FAILED`
- **`WAITING_FOR_APPROVAL`** → `ACT`, `FAILED`, `ESCALATED`
- **`ACT`** → `CHECK`, `FAILED`, `ESCALATED`
- **`CHECK`** → `COMPLETED`, `PLAN`, `WAITING_FOR_EXTERNAL_RESPONSE`, `ESCALATED`, `FAILED`
- **`WAITING_FOR_EXTERNAL_RESPONSE`** → `CHECK`, `PLAN`, `ESCALATED`, `FAILED`
- **Terminal States (`COMPLETED`, `ESCALATED`, `FAILED`):** No outgoing transitions allowed. Any invalid transition raises `AgentTransitionError`.

---

## 2. Agent Context & Persistence Design

Stored in a dedicated `agent_runs` table (`backend/app/models/agent_run.py`, Alembic migration `20261207_0004_add_agent_runs.py`), referencing `cases.case_id` and `animals.animal_id` without modifying `Animal` or `Case` tables:
- `run_id`, `case_id`, `animal_id`, `current_state`, `objective`
- `planned_action` (`action_id`, `action_type`, `is_simulated`, `requires_approval`)
- `executed_action_ids` (prevents duplicate execution / retrying completed actions)
- `action_history` (append-only audit log with `state`, `event`, `action_id`, `outcome`, `is_simulated`, `timestamp`)
- `approval_required`, `approval_status`, `approved_action_id`
- `retry_count`, `retry_limit`, `external_response_status`, `last_error`, `created_at`, `updated_at`

---

## 3. Deterministic Planning, Safety & Approval Gates

Implemented in `backend/app/agents/orchestrator.py`:
- **No Diagnosis or Prescription:** Requests containing `diagnose`, `diagnosis`, `prescribe`, `prescription`, `medication_dosage`, or `medicine_dosage` are rejected immediately (`AgentSafetyError` → HTTP `400`).
- **Urgent Warning Signs:** `urgent_warning_signs: true` deterministically plans `vet_escalation_prepare` (`is_simulated: true`) and transitions to `ESCALATED`.
- **Ambiguous / Missing Info:** `clarification_needed: true` or empty `farmer_observations` transitions to `WAITING_FOR_EXTERNAL_RESPONSE` (`awaiting_clarification`) rather than inventing answers.
- **Non-Bypassable Action-Specific Approval:** Actions involving `involves_money`, `involves_legal_commitment`, or `involves_personal_data` enter `WAITING_FOR_APPROVAL`. Execution in `ACT` is blocked (`AgentApprovalError` → HTTP `409`) unless `approval_status == "approved"` AND `approved_action_id == planned_action["action_id"]`. Rejecting approval transitions to `FAILED` without execution.

---

## 4. Retry & Duplicate-Action Rules

- `record_action_outcome()` checks `executed_action_ids` first; completed actions cannot be retried or re-executed (`AgentDuplicateActionError` → HTTP `409`).
- Retryable failures with `retry_count < retry_limit` increment `retry_count`, preserve the exact `action_id`, and transition `ACT → CHECK → PLAN → ACT`.
- Retryable failures at `retry_count >= retry_limit` transition to `ESCALATED`.
- Non-retryable failures transition to `FAILED`.

---

## 5. Minimal API Endpoints (`backend/app/api/agent.py`)

- `POST /api/v1/agent/runs` — Start a deterministic run for an existing `case_id` (`201`, `404` if missing case, `400` if prohibited).
- `GET /api/v1/agent/runs/{run_id}` — Inspect persisted run state and `action_history`.
- `POST /api/v1/agent/runs/{run_id}/approval` — Approve or reject a specific `action_id`.
- `POST /api/v1/agent/runs/{run_id}/outcome` — Record `success` or `failure` (`retryable`) outcome.

---

## 6. Validation Results (`2026-12-07`)

- **Backend (`pytest -v`):** **27 passed** (`0.39s`) — including 10 new agent tests in `backend/tests/test_agent.py`.
- **Alembic (`alembic heads`):** `20261207_0004 (head)`.
- **Docker Compose (`docker compose config -q`):** Valid; Docker daemon not running on host so live PostgreSQL migration execution remains pending.
- **Frontend Regression:** `npm test` (29/29 passed), `oxlint` (0 warnings/0 errors), `vite build` (74ms).

---

## 7. Implemented vs. Planned Future Behaviour

- **Implemented now:** Deterministic state machine, `agent_runs` persistence, action-specific approval gates, retry limits, duplicate prevention, safety refusals.
- **Planned future work (Pending Person B & C):** Real PostGIS vet lookup + `SIMULATED` vet/SMS dispatch (`Day 3+`), Person C red-flag rules & RAG integration, Person B voice/ID integration, and live PostgreSQL testing.
