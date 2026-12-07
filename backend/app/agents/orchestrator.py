from datetime import datetime, timezone
from uuid import UUID
import uuid

from sqlalchemy.orm import Session

from app.agents.state_machine import AgentState, validate_transition
from app.models.agent_run import AgentRun
from app.models.case import Case
from app.schemas.agent import (
    AgentApprovalRequest,
    AgentOutcomeRequest,
    AgentStartRequest,
)

PROHIBITED_TERMS = (
    "diagnose",
    "diagnosis",
    "prescribe",
    "prescription",
    "medication_dosage",
    "medicine_dosage",
)


class AgentCaseNotFoundError(LookupError):
    """Raised when the target Case does not exist."""


class AgentRunNotFoundError(LookupError):
    """Raised when the target AgentRun does not exist."""


class AgentSafetyError(ValueError):
    """Raised when a prohibited medical/diagnostic/prescription action is requested."""


class AgentApprovalError(ValueError):
    """Raised when approval is missing, mismatched, or invalid."""


class AgentDuplicateActionError(ValueError):
    """Raised when attempting to re-execute or retry an already completed action."""


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _append_history(
    run: AgentRun,
    *,
    state: str,
    event: str,
    outcome: str,
    action_id: str | None = None,
    is_simulated: bool = False,
) -> None:
    entry = {
        "state": state,
        "event": event,
        "action_id": action_id,
        "outcome": outcome,
        "is_simulated": is_simulated,
        "timestamp": _utc_iso(),
    }
    run.action_history = [*(run.action_history or []), entry]


def _transition(
    run: AgentRun,
    target_state: AgentState,
    *,
    event: str,
    outcome: str,
    action_id: str | None = None,
    is_simulated: bool = False,
) -> None:
    validated = validate_transition(run.current_state, target_state)
    run.current_state = validated.value
    _append_history(
        run,
        state=validated.value,
        event=event,
        outcome=outcome,
        action_id=action_id,
        is_simulated=is_simulated,
    )


def _check_prohibited_request(req: AgentStartRequest) -> None:
    combined = f"{req.requested_action_type} {req.objective}".lower()
    for term in PROHIBITED_TERMS:
        if term in combined:
            raise AgentSafetyError(
                "Prohibited action: PashuMitra must never diagnose or prescribe medication."
            )


def assert_action_permitted(run: AgentRun) -> None:
    """Enforce non-bypassable approval and state checks before acting."""
    if run.current_state != AgentState.ACT.value:
        raise AgentApprovalError(
            f"Agent cannot act while in state '{run.current_state}'."
        )
    if not run.planned_action:
        raise AgentApprovalError("No planned action exists to execute.")

    action_id = run.planned_action.get("action_id")
    if action_id in (run.executed_action_ids or []):
        raise AgentDuplicateActionError(
            f"Action '{action_id}' has already been executed."
        )

    if run.approval_required:
        if (
            run.approval_status != "approved"
            or run.approved_action_id != action_id
        ):
            raise AgentApprovalError(
                "Explicit family approval for this specific action is required before execution."
            )


def start_agent_run(session: Session, req: AgentStartRequest) -> AgentRun:
    """Start a deterministic agent run for an existing Case."""
    _check_prohibited_request(req)

    case = session.get(Case, req.case_id)
    if case is None:
        raise AgentCaseNotFoundError(f"Case '{req.case_id}' was not found.")

    run = AgentRun(
        run_id=uuid.uuid4(),
        case_id=case.case_id,
        animal_id=case.animal_id,
        current_state=AgentState.UNDERSTAND.value,
        objective=req.objective.strip(),
        planned_action=None,
        executed_action_ids=[],
        action_history=[],
        approval_required=False,
        approval_status="not_required",
        approved_action_id=None,
        retry_count=0,
        retry_limit=req.retry_limit,
        external_response_status="none",
        last_error=None,
    )
    _append_history(
        run,
        state=AgentState.UNDERSTAND.value,
        event="run_started",
        outcome="captured_case_context",
    )

    if req.clarification_needed or not case.farmer_observations.strip():
        run.external_response_status = "awaiting_clarification"
        _transition(
            run,
            AgentState.WAITING_FOR_EXTERNAL_RESPONSE,
            event="clarification_required",
            outcome="awaiting_farmer_clarification",
        )
        session.add(run)
        session.commit()
        session.refresh(run)
        return run

    _transition(
        run,
        AgentState.PLAN,
        event="context_understood",
        outcome="entering_plan",
    )

    action_id = str(uuid.uuid4())

    if req.urgent_warning_signs:
        run.planned_action = {
            "action_id": action_id,
            "action_type": "vet_escalation_prepare",
            "is_simulated": True,
            "requires_approval": False,
        }
        run.external_response_status = "awaiting_vet"
        _transition(
            run,
            AgentState.ESCALATED,
            event="urgent_warning_signs_detected",
            outcome="veterinary_escalation_triggered_simulated",
            action_id=action_id,
            is_simulated=True,
        )
        session.add(run)
        session.commit()
        session.refresh(run)
        return run

    requires_approval = (
        req.involves_money
        or req.involves_legal_commitment
        or req.involves_personal_data
    )

    run.planned_action = {
        "action_id": action_id,
        "action_type": req.requested_action_type.strip(),
        "is_simulated": True,
        "requires_approval": requires_approval,
    }

    if requires_approval:
        run.approval_required = True
        run.approval_status = "pending"
        run.approved_action_id = None
        _transition(
            run,
            AgentState.WAITING_FOR_APPROVAL,
            event="approval_gate_triggered",
            outcome="awaiting_family_approval",
            action_id=action_id,
            is_simulated=True,
        )
    else:
        _transition(
            run,
            AgentState.ACT,
            event="plan_ready",
            outcome="ready_for_action",
            action_id=action_id,
            is_simulated=True,
        )

    session.add(run)
    session.commit()
    session.refresh(run)
    return run


def get_agent_run(session: Session, run_id: UUID) -> AgentRun:
    run = session.get(AgentRun, run_id)
    if run is None:
        raise AgentRunNotFoundError(f"AgentRun '{run_id}' was not found.")
    return run


def submit_approval(
    session: Session, run_id: UUID, req: AgentApprovalRequest
) -> AgentRun:
    """Record explicit family approval or rejection tied to a specific action_id."""
    run = get_agent_run(session, run_id)

    if run.current_state != AgentState.WAITING_FOR_APPROVAL.value:
        raise AgentApprovalError(
            f"Run is in state '{run.current_state}', not WAITING_FOR_APPROVAL."
        )

    planned_action_id = (
        run.planned_action.get("action_id") if run.planned_action else None
    )
    if planned_action_id != req.action_id:
        raise AgentApprovalError(
            "Approval action_id does not match the pending planned action."
        )

    if not req.approved:
        run.approval_status = "rejected"
        run.approved_action_id = None
        run.last_error = req.reason or "Family approval rejected."
        _transition(
            run,
            AgentState.FAILED,
            event="approval_rejected",
            outcome="stopped_without_execution",
            action_id=req.action_id,
        )
    else:
        run.approval_status = "approved"
        run.approved_action_id = req.action_id
        _transition(
            run,
            AgentState.ACT,
            event="approval_granted",
            outcome="authorized_specific_action",
            action_id=req.action_id,
            is_simulated=True,
        )

    session.commit()
    session.refresh(run)
    return run


def record_action_outcome(
    session: Session, run_id: UUID, req: AgentOutcomeRequest
) -> AgentRun:
    """Check action outcome and transition to COMPLETED, PLAN (retry), ESCALATED, or FAILED."""
    run = get_agent_run(session, run_id)

    if req.action_id in (run.executed_action_ids or []):
        raise AgentDuplicateActionError(
            f"Action '{req.action_id}' has already completed and cannot be retried."
        )

    assert_action_permitted(run)

    planned_action_id = (
        run.planned_action.get("action_id") if run.planned_action else None
    )
    if planned_action_id != req.action_id:
        raise AgentApprovalError(
            "Outcome action_id does not match the active planned action."
        )

    _transition(
        run,
        AgentState.CHECK,
        event="action_outcome_received",
        outcome=req.outcome,
        action_id=req.action_id,
        is_simulated=True,
    )

    if req.outcome == "success":
        run.executed_action_ids = [
            *(run.executed_action_ids or []),
            req.action_id,
        ]
        run.last_error = None
        _transition(
            run,
            AgentState.COMPLETED,
            event="outcome_verified",
            outcome="completed",
            action_id=req.action_id,
            is_simulated=True,
        )
    elif req.retryable and run.retry_count < run.retry_limit:
        run.retry_count += 1
        run.last_error = req.error_message or "Retryable action failure."
        _transition(
            run,
            AgentState.PLAN,
            event="retry_scheduled",
            outcome=f"retrying_attempt_{run.retry_count}",
            action_id=req.action_id,
            is_simulated=True,
        )
        _transition(
            run,
            AgentState.ACT,
            event="retry_ready",
            outcome="preserving_action_identity",
            action_id=req.action_id,
            is_simulated=True,
        )
    elif req.retryable:
        run.last_error = req.error_message or "Retry limit reached."
        _transition(
            run,
            AgentState.ESCALATED,
            event="retry_limit_reached",
            outcome="escalated_after_max_retries",
            action_id=req.action_id,
            is_simulated=True,
        )
    else:
        run.last_error = req.error_message or "Non-retryable action failure."
        _transition(
            run,
            AgentState.FAILED,
            event="permanent_action_failure",
            outcome="failed",
            action_id=req.action_id,
        )

    session.commit()
    session.refresh(run)
    return run
