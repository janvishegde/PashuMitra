import uuid
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.agents.context import gather_case_context
from app.agents.executors import executor_for
from app.agents.state_machine import TERMINAL_STATES, AgentState, validate_transition
from app.agents.vet_candidates import chosen_first, vet_candidates, vet_names
from app.models.agent_run import AgentRun
from app.models.auth import User
from app.models.case import Case
from app.models.vet_contact import VetContactAttempt
from app.schemas.agent import (
    AgentApprovalRequest,
    AgentExternalResponseRequest,
    AgentOutcomeRequest,
    AgentStartRequest,
)
from app.services.approvals import hash_action, latest_decision, record_decision
from app.services.rag.guard import find_prohibited_term


class AgentCaseNotFoundError(LookupError):
    """Raised when the target Case does not exist."""


class AgentRunNotFoundError(LookupError):
    """Raised when the target AgentRun does not exist."""


class AgentSafetyError(ValueError):
    """Raised when a prohibited medical/diagnostic/prescription action is requested."""


class AgentDuplicateRunError(ValueError):
    """Raised when the case already has an unfinished agent run."""


class AgentApprovalError(ValueError):
    """Raised when approval is missing, mismatched, or invalid."""


class AgentDuplicateActionError(ValueError):
    """Raised when attempting to re-execute or retry an already completed action."""


def _utc_iso() -> str:
    return datetime.now(UTC).isoformat()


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
    if find_prohibited_term(f"{req.requested_action_type} {req.objective}") is not None:
        raise AgentSafetyError(
            "Prohibited action: PashuMitra must never diagnose or prescribe medication."
        )


AGENT_SUBJECT = "agent_action"
CLOSED_CASE_STATUSES = ("closed", "resolved")


def action_hash_for(run: AgentRun) -> str:
    """Hash of exactly what a family member is asked to approve for this run."""
    planned = run.planned_action or {}
    covered = {
        "run_id": str(run.run_id),
        "case_id": str(run.case_id),
        "objective": run.objective,
        "action_id": planned.get("action_id"),
        "action_type": planned.get("action_type"),
    }
    # The recipient is part of what was approved. Absent for runs without a chosen vet.
    if planned.get("vet_id"):
        covered["vet_id"] = planned["vet_id"]
    return hash_action(covered)


def _case_is_urgent(case: Case) -> bool:
    """Urgency recorded by the warning-sign checklist (BL-6.1). Can only add caution."""
    meta = case.triage_metadata
    return isinstance(meta, dict) and meta.get("urgency") == "urgent"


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


def _verify_approval_binding(session: Session, run: AgentRun) -> None:
    """The approval on record must cover the action exactly as it is now (BL-8.3)."""
    if not run.approval_required:
        return
    decision = latest_decision(session, AGENT_SUBJECT, str(run.run_id))
    if decision is None or not decision.approved:
        raise AgentApprovalError("No recorded approval for this action.")
    if decision.action_hash != action_hash_for(run):
        raise AgentApprovalError("The action changed after approval. Approve it again.")


def start_agent_run(session: Session, req: AgentStartRequest) -> AgentRun:
    """Start a deterministic agent run for an existing Case."""
    _check_prohibited_request(req)

    case = session.get(Case, req.case_id)
    if case is None:
        raise AgentCaseNotFoundError(f"Case '{req.case_id}' was not found.")
    if case.status in CLOSED_CASE_STATUSES:
        raise AgentDuplicateRunError("This case is closed.")
    vet_name = None
    if req.vet_id is not None:
        vet_name = vet_names(session, [req.vet_id]).get(req.vet_id)
        if vet_name is None:
            raise AgentCaseNotFoundError(f"Vet '{req.vet_id}' was not found.")
    chosen = {"vet_id": str(req.vet_id), "vet_name": vet_name} if req.vet_id else {}

    active = session.scalar(
        select(AgentRun.run_id).where(
            AgentRun.case_id == case.case_id,
            AgentRun.current_state.not_in([st.value for st in TERMINAL_STATES]),
        )
    )
    if active is not None:
        raise AgentDuplicateRunError(f"Case '{case.case_id}' already has an active agent run.")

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
    run.context = gather_case_context(session, case)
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
        _commit_new_run(session, run)
        return run

    _transition(
        run,
        AgentState.PLAN,
        event="context_understood",
        outcome="entering_plan",
    )

    action_id = str(uuid.uuid4())

    if req.urgent_warning_signs or _case_is_urgent(case):
        run.planned_action = {
            "action_id": action_id,
            "action_type": "vet_escalation_prepare",
            "is_simulated": True,
            "requires_approval": False,
            **chosen,
        }
        run.external_response_status = "awaiting_vet"
        candidates = vet_candidates(session, case, req.latitude, req.longitude)
        if req.vet_id and vet_name:
            candidates = chosen_first(candidates, req.vet_id, vet_name)
        run.context = {**(run.context or {}), "vet_candidates": candidates}
        _transition(
            run,
            AgentState.WAITING_FOR_EXTERNAL_RESPONSE,
            event="urgent_warning_signs_detected",
            outcome="awaiting_vet_response_simulated",
            action_id=action_id,
            is_simulated=True,
        )
        _open_attempt(session, run, 1)
        _commit_new_run(session, run)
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
        **chosen,
    }
    if req.vet_id and vet_name:
        nobody = {"vets": [], "location_used": False, "reason": "chosen_by_family"}
        run.context = {
            **(run.context or {}),
            "vet_candidates": chosen_first(nobody, req.vet_id, vet_name),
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

    _commit_new_run(session, run)
    return run


def _candidate_vet_id(run: AgentRun, number: int) -> UUID | None:
    vets = ((run.context or {}).get("vet_candidates") or {}).get("vets") or []
    if 0 < number <= len(vets):
        return UUID(vets[number - 1]["vet_id"])
    return None


def _open_attempt(session: Session, run: AgentRun, number: int) -> None:
    """Record that a (simulated) vet contact attempt has started, with the next-nearest vet
    when candidates are known (BL-7.7). No candidate means the attempt is unassigned."""
    session.add(
        VetContactAttempt(
            run_id=run.run_id,
            attempt_number=number,
            vet_id=_candidate_vet_id(run, number),
            is_simulated=True,
        )
    )


def _close_attempt(session: Session, run: AgentRun, outcome: str, note: str | None) -> None:
    attempt = session.scalars(
        select(VetContactAttempt)
        .where(VetContactAttempt.run_id == run.run_id, VetContactAttempt.outcome == "pending")
        .order_by(VetContactAttempt.attempt_number.desc())
        .limit(1)
    ).first()
    if attempt is not None:
        attempt.outcome = outcome
        attempt.note = note
        attempt.finished_at = datetime.now(UTC)


def list_contact_attempts(session: Session, run_id: UUID) -> list[VetContactAttempt]:
    get_agent_run(session, run_id)
    return list(
        session.scalars(
            select(VetContactAttempt)
            .where(VetContactAttempt.run_id == run_id)
            .order_by(VetContactAttempt.attempt_number)
        )
    )


def _commit_new_run(session: Session, run: AgentRun) -> None:
    session.add(run)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise AgentDuplicateRunError("Case already has an active agent run.") from exc
    session.refresh(run)


def stop_runs_for_closed_case(session: Session, case_id: UUID) -> None:
    """A closed case needs no help: unfinished runs stop, so nothing can still be approved
    or sent. Does not commit; the caller's transaction covers it."""
    runs = session.scalars(
        select(AgentRun).where(
            AgentRun.case_id == case_id,
            AgentRun.current_state.not_in([st.value for st in TERMINAL_STATES]),
        )
    ).all()
    for run in runs:
        _close_attempt(session, run, "cancelled", "Case closed.")
        _transition(run, AgentState.FAILED, event="case_closed", outcome="stopped")


def get_agent_run(session: Session, run_id: UUID) -> AgentRun:
    run = session.get(AgentRun, run_id)
    if run is None:
        raise AgentRunNotFoundError(f"AgentRun '{run_id}' was not found.")
    return run


def submit_approval(
    session: Session,
    run_id: UUID,
    req: AgentApprovalRequest,
    verified_user: "User | None" = None,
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

    record_decision(
        session,
        subject_type=AGENT_SUBJECT,
        subject_id=str(run.run_id),
        action_id=req.action_id,
        action_hash=action_hash_for(run),
        approved=req.approved,
        approver_label=req.approver_label,
        reason=req.reason,
        verified_user=verified_user,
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
    _verify_approval_binding(session, run)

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


def record_external_response(
    session: Session, run_id: UUID, req: AgentExternalResponseRequest
) -> AgentRun:
    """Apply a (simulated) vet response. Declines/no-response try the next vet until the limit."""
    run = get_agent_run(session, run_id)

    if (
        run.current_state != AgentState.WAITING_FOR_EXTERNAL_RESPONSE.value
        or run.external_response_status != "awaiting_vet"
    ):
        raise AgentApprovalError(
            f"Run in state '{run.current_state}' is not waiting for a vet response."
        )
    planned_action_id = run.planned_action.get("action_id") if run.planned_action else None
    if planned_action_id != req.action_id:
        raise AgentApprovalError("Response action_id does not match the planned action.")

    _close_attempt(session, run, req.response, req.note)
    if req.response == "vet_accepted":
        _transition(
            run, AgentState.CHECK, event="vet_response_received", outcome="vet_accepted",
            action_id=req.action_id, is_simulated=True,
        )
        run.executed_action_ids = [*(run.executed_action_ids or []), req.action_id]
        run.external_response_status = "vet_accepted"
        run.last_error = None
        _transition(
            run, AgentState.COMPLETED, event="vet_confirmed", outcome="completed",
            action_id=req.action_id, is_simulated=True,
        )
    elif run.retry_count < run.retry_limit:
        run.retry_count += 1
        _open_attempt(session, run, run.retry_count + 1)
        run.last_error = req.note or f"Vet {req.response}."
        _transition(
            run, AgentState.PLAN, event="next_vet_selected",
            outcome=f"trying_next_vet_attempt_{run.retry_count}",
            action_id=req.action_id, is_simulated=True,
        )
        _transition(
            run, AgentState.WAITING_FOR_EXTERNAL_RESPONSE, event="vet_contacted_simulated",
            outcome="awaiting_vet_response_simulated", action_id=req.action_id, is_simulated=True,
        )
    else:
        run.external_response_status = "no_vet_available"
        run.last_error = req.note or "No vet responded. Farmer must call a vet directly."
        _transition(
            run, AgentState.ESCALATED, event="vet_attempts_exhausted",
            outcome="handed_to_farmer_to_call_directly", action_id=req.action_id,
            is_simulated=True,
        )

    session.commit()
    session.refresh(run)
    return run


class AgentNoExecutorError(ValueError):
    """Raised when the planned action type has no registered executor."""


def execute_planned_action(session: Session, run_id: UUID) -> AgentRun:
    """Run the registered (simulated) executor for the approved planned action (BL-6.2).

    The same checks as reporting an outcome apply: correct state, no duplicate execution and,
    where required, an approval that still matches the action exactly.
    """
    run = get_agent_run(session, run_id)
    assert_action_permitted(run)
    _verify_approval_binding(session, run)
    planned = run.planned_action or {}
    executor = executor_for(str(planned.get("action_type")))
    if executor is None:
        raise AgentNoExecutorError(
            f"No executor is registered for action type '{planned.get('action_type')}'."
        )
    action_id = str(planned.get("action_id"))
    try:
        result = executor(session, run)
    except Exception as exc:  # executor failure is a recorded, retryable outcome
        session.rollback()
        run = get_agent_run(session, run_id)
        return record_action_outcome(
            session,
            run_id,
            AgentOutcomeRequest(
                action_id=action_id, outcome="failure", retryable=True,
                error_message=f"Executor failed: {exc}"[:500],
            ),
        )
    results = dict((run.context or {}).get("results") or {})
    results[action_id] = {**result, "is_simulated": True}
    run.context = {**(run.context or {}), "results": results}
    return record_action_outcome(
        session, run_id, AgentOutcomeRequest(action_id=action_id, outcome="success")
    )


def expire_stale_vet_attempts(
    session: Session, *, timeout_minutes: int = 30, now: datetime | None = None
) -> list[UUID]:
    """Treat vet attempts pending longer than the timeout as 'no_response' and move on to the
    next vet (or escalate to the farmer). Meant for a periodic worker tick (BL-6.5, 7.7)."""
    now = now or datetime.now(UTC)
    cutoff = now - timedelta(minutes=timeout_minutes)
    stale = session.scalars(
        select(VetContactAttempt).where(VetContactAttempt.outcome == "pending")
    ).all()
    advanced: list[UUID] = []
    for attempt in stale:
        started = attempt.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=UTC)
        if started > cutoff:
            continue
        run = session.get(AgentRun, attempt.run_id)
        if run is None or run.external_response_status != "awaiting_vet" or not run.planned_action:
            continue
        record_external_response(
            session,
            run.run_id,
            AgentExternalResponseRequest(
                action_id=str(run.planned_action["action_id"]),
                response="no_response",
                note=f"No response within {timeout_minutes} minutes (simulated timeout).",
            ),
        )
        advanced.append(run.run_id)
    return advanced
