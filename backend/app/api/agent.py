from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents import (
    AgentApprovalError,
    AgentCaseNotFoundError,
    AgentDuplicateActionError,
    AgentDuplicateRunError,
    AgentNoExecutorError,
    AgentRunNotFoundError,
    AgentSafetyError,
    AgentTransitionError,
    execute_planned_action,
    expire_stale_vet_attempts,
    get_agent_run,
    list_contact_attempts,
    record_action_outcome,
    record_external_response,
    start_agent_run,
    submit_approval,
)
from app.api.auth import operator, optional_user, require_user_if_configured
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.agent_run import AgentRun
from app.models.auth import User
from app.schemas.agent import (
    ActionHistoryEntry,
    AgentApprovalRequest,
    AgentExternalResponseRequest,
    AgentOutcomeRequest,
    AgentRunResponse,
    AgentStartRequest,
)
from app.services.approvals import (
    NotHouseholdOwnerError,
    household_of_case,
    require_household_owner,
)

router = APIRouter(
    prefix="/api/v1/agent", tags=["agent"], dependencies=[Depends(require_user_if_configured)]
)


def _require_member(db: Session, user: User | None, case_id: UUID) -> None:
    """A signed-in caller may only see or act on runs for their own household (BL-11.2).
    Without sign-in the check is skipped, which REQUIRE_AUTH forbids outside development."""
    if user is None:
        return
    from app.services.auth import role_in_household

    household_id = household_of_case(db, case_id)
    if household_id is None or role_in_household(db, user, household_id) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You are not a member of this household.")


def _run_for(db: Session, user: User | None, run_id: UUID) -> AgentRun:
    try:
        run = get_agent_run(db, run_id)
    except AgentRunNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    _require_member(db, user, run.case_id)
    return run


def _run_for_operator(
    db: Session, user: User | None, settings: Settings, run_id: UUID
) -> AgentRun:
    """An allow-listed operator is not a household member, so is not checked as one. With no
    allow-list (development only) a signed-in caller is still limited to their household."""
    if not settings.operator_phones.strip():
        return _run_for(db, user, run_id)
    try:
        return get_agent_run(db, run_id)
    except AgentRunNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


def _to_response(run: AgentRun) -> AgentRunResponse:
    return AgentRunResponse(
        run_id=run.run_id,
        case_id=run.case_id,
        animal_id=run.animal_id,
        current_state=run.current_state,
        objective=run.objective,
        planned_action=run.planned_action,
        executed_action_ids=run.executed_action_ids,
        action_history=[ActionHistoryEntry.model_validate(e) for e in run.action_history or []],
        approval_required=run.approval_required,
        approval_status=run.approval_status,
        approved_action_id=run.approved_action_id,
        retry_count=run.retry_count,
        retry_limit=run.retry_limit,
        external_response_status=run.external_response_status,
        last_error=run.last_error,
        context=run.context,
        created_at=run.created_at,
        updated_at=run.updated_at,
    )


@router.post(
    "/runs",
    response_model=AgentRunResponse,
    status_code=status.HTTP_201_CREATED,
)
def start_run(
    request: AgentStartRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> AgentRunResponse:
    _require_member(db, user, request.case_id)
    try:
        run = start_agent_run(db, request)
        return _to_response(run)
    except AgentCaseNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except AgentSafetyError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    except AgentDuplicateRunError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc


@router.get("/runs/{run_id}", response_model=AgentRunResponse)
def inspect_run(
    run_id: UUID,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> AgentRunResponse:
    return _to_response(_run_for(db, user, run_id))


@router.post("/runs/{run_id}/approval", response_model=AgentRunResponse)
def approve_run_action(
    run_id: UUID,
    request: AgentApprovalRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> AgentRunResponse:
    try:
        if user is not None:
            # Signed in: only the household owner may approve, and the record is marked verified.
            run = get_agent_run(db, run_id)
            require_household_owner(db, user, household_of_case(db, run.case_id))
        return _to_response(submit_approval(db, run_id, request, verified_user=user))
    except NotHouseholdOwnerError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except AgentRunNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except (AgentApprovalError, AgentTransitionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc


@router.post("/runs/{run_id}/outcome", response_model=AgentRunResponse)
def record_run_outcome(
    run_id: UUID,
    request: AgentOutcomeRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(operator),
    settings: Settings = Depends(get_settings),
) -> AgentRunResponse:
    _run_for_operator(db, user, settings, run_id)
    try:
        return _to_response(record_action_outcome(db, run_id, request))
    except AgentRunNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except (
        AgentApprovalError,
        AgentDuplicateActionError,
        AgentTransitionError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc


@router.post("/runs/{run_id}/external-response", response_model=AgentRunResponse)
def record_vet_response(
    run_id: UUID,
    request: AgentExternalResponseRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(operator),
    settings: Settings = Depends(get_settings),
) -> AgentRunResponse:
    _run_for_operator(db, user, settings, run_id)
    try:
        return _to_response(record_external_response(db, run_id, request))
    except AgentRunNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except (AgentApprovalError, AgentTransitionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(exc)
        ) from exc


class ContactAttemptOut(BaseModel):
    attempt_number: int
    vet_id: UUID | None
    is_simulated: bool
    outcome: str
    note: str | None
    started_at: datetime
    finished_at: datetime | None


@router.get("/runs/{run_id}/contact-attempts", response_model=list[ContactAttemptOut])
def contact_attempts(
    run_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> list[ContactAttemptOut]:
    """Every vet contact attempt for the run and what came of it. Simulated until real
    contact exists; the flag is always shown so no one assumes help was sent."""
    _run_for(db, user, run_id)
    try:
        rows = list_contact_attempts(db, run_id)
    except AgentRunNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return [ContactAttemptOut.model_validate(r, from_attributes=True) for r in rows]


@router.post("/runs/{run_id}/execute", response_model=AgentRunResponse)
def execute_run_action(
    run_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> AgentRunResponse:
    """Run the registered SIMULATED executor for the planned action (BL-6.2)."""
    _run_for(db, user, run_id)
    try:
        return _to_response(execute_planned_action(db, run_id))
    except AgentNoExecutorError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    except (AgentApprovalError, AgentDuplicateActionError, AgentTransitionError) as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


class ExpireOut(BaseModel):
    advanced_run_ids: list[UUID]


@router.post(
    "/maintenance/expire-vet-attempts",
    response_model=ExpireOut,
    dependencies=[Depends(operator)],
)
def expire_vet_attempts(timeout_minutes: int = 30, db: Session = Depends(get_db)) -> ExpireOut:
    """Worker tick: pending vet attempts older than the timeout count as 'no response' and the
    next vet is tried (simulated). A scheduler calling this is not set up yet."""
    if not 1 <= timeout_minutes <= 1440:
        raise HTTPException(422, "timeout_minutes must be between 1 and 1440.")
    advanced = expire_stale_vet_attempts(db, timeout_minutes=timeout_minutes)
    return ExpireOut(advanced_run_ids=advanced)
