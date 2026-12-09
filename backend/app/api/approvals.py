from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.orchestrator import AGENT_SUBJECT
from app.api.auth import optional_user, require_user_if_configured
from app.db.session import get_db
from app.models.agent_run import AgentRun
from app.models.auth import User
from app.models.case import Case
from app.models.claim import Claim
from app.services import claims as claim_service
from app.services.approvals import (
    NotHouseholdOwnerError,
    household_of_case,
    list_decisions,
    require_household_owner,
)

router = APIRouter(
    prefix="/api/v1",
    tags=["approvals", "claims"],
    dependencies=[Depends(require_user_if_configured)],
)


class DecisionOut(BaseModel):
    approval_id: UUID
    action_id: str
    approved: bool
    approver_label: str
    approver_verified: bool
    reason: str | None
    decided_at: datetime


class PendingApproval(BaseModel):
    run_id: UUID
    case_id: UUID
    objective: str
    action_id: str
    action_type: str
    is_simulated: bool
    case_context: str


class ClaimPayload(BaseModel):
    animal: dict[str, Any]
    case: dict[str, Any]
    family_input: dict[str, str | None]
    documents: dict[str, bool] = Field(default_factory=dict)
    notice: str


class ClaimOut(BaseModel):
    claim_id: UUID
    case_id: UUID
    status: str
    is_draft: bool
    is_simulated: bool = True
    payload: ClaimPayload
    missing_fields: list[str]
    simulated_reference: str | None
    notice: str


class ClaimCreate(BaseModel):
    case_id: UUID


class ClaimEdit(BaseModel):
    insurer_name: str | None = Field(default=None, max_length=120)
    policy_number: str | None = Field(default=None, max_length=60)
    incident_date: str | None = Field(default=None, max_length=20)
    incident_description: str | None = Field(default=None, max_length=1000)


class ClaimDecision(BaseModel):
    approved: bool
    approver_label: str = Field(min_length=1, max_length=80)
    reason: str | None = Field(default=None, max_length=300)


_STATUS = {
    "CASE_NOT_FOUND": 404,
    "ANIMAL_NOT_FOUND": 404,
    "CLAIM_NOT_FOUND": 404,
    "UNKNOWN_DOCUMENT": 404,
}


def _fail(exc: claim_service.ClaimError) -> HTTPException:
    return HTTPException(status_code=_STATUS.get(exc.code, 409), detail=str(exc))


def _member_of_case(db: Session, user: User | None, case_id: UUID) -> None:
    """Signed-in callers only see and change their own household's claims and runs (BL-11.2)."""
    if user is None:
        return
    from app.services.auth import role_in_household

    household_id = household_of_case(db, case_id)
    if household_id is None or role_in_household(db, user, household_id) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You are not a member of this household.")


def _claim_for(db: Session, user: User | None, claim_id: UUID) -> Claim:
    try:
        claim = claim_service.get_claim(db, claim_id)
    except claim_service.ClaimError as exc:
        raise _fail(exc) from exc
    _member_of_case(db, user, claim.case_id)
    return claim


def _claim_out(claim: Claim) -> ClaimOut:
    submitted = claim.status == "submitted_simulated"
    return ClaimOut(
        claim_id=claim.claim_id,
        case_id=claim.case_id,
        status=claim.status,
        is_draft=claim.status == "draft",
        payload=ClaimPayload.model_validate(claim.payload),
        missing_fields=claim_service.missing_fields(claim.payload),
        simulated_reference=claim.simulated_reference,
        notice=(
            "SIMULATED submission. Nothing was sent to any insurer."
            if submitted
            else "DRAFT. Not submitted to any insurer."
        ),
    )


@router.get("/agent/approvals/pending", response_model=list[PendingApproval])
def pending_approvals(
    db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> list[PendingApproval]:
    runs = db.scalars(
        select(AgentRun).where(AgentRun.current_state == "WAITING_FOR_APPROVAL")
    ).all()
    out: list[PendingApproval] = []
    for run in runs:
        if user is not None:
            try:
                _member_of_case(db, user, run.case_id)
            except HTTPException:
                continue
        case = db.get(Case, run.case_id)
        planned = run.planned_action or {}
        out.append(
            PendingApproval(
                run_id=run.run_id,
                case_id=run.case_id,
                objective=run.objective,
                action_id=str(planned.get("action_id")),
                action_type=str(planned.get("action_type")),
                is_simulated=bool(planned.get("is_simulated", True)),
                case_context=case.farmer_observations if case else "",
            )
        )
    return out


@router.get("/agent/runs/{run_id}/approvals", response_model=list[DecisionOut])
def run_approval_history(
    run_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> list[DecisionOut]:
    run = db.get(AgentRun, run_id)
    if run is not None:
        _member_of_case(db, user, run.case_id)
    return [
        DecisionOut.model_validate(d, from_attributes=True)
        for d in list_decisions(db, AGENT_SUBJECT, str(run_id))
    ]


@router.post("/claims", response_model=ClaimOut, status_code=status.HTTP_201_CREATED)
def create_claim(
    body: ClaimCreate, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> ClaimOut:
    _member_of_case(db, user, body.case_id)
    try:
        return _claim_out(claim_service.create_draft(db, body.case_id))
    except claim_service.ClaimError as exc:
        raise _fail(exc) from exc


@router.get("/claims/{claim_id}", response_model=ClaimOut)
def read_claim(
    claim_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> ClaimOut:
    return _claim_out(_claim_for(db, user, claim_id))


@router.patch("/claims/{claim_id}", response_model=ClaimOut)
def edit_claim(
    claim_id: UUID,
    body: ClaimEdit,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> ClaimOut:
    _claim_for(db, user, claim_id)
    try:
        fields = body.model_dump(exclude_unset=True)
        return _claim_out(claim_service.update_draft(db, claim_id, fields))
    except claim_service.ClaimError as exc:
        raise _fail(exc) from exc


@router.post("/claims/{claim_id}/approval", response_model=ClaimOut)
def decide_claim(
    claim_id: UUID,
    body: ClaimDecision,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> ClaimOut:
    try:
        if user is not None:
            existing = claim_service.get_claim(db, claim_id)
            require_household_owner(db, user, household_of_case(db, existing.case_id))
        claim = claim_service.decide(
            db,
            claim_id,
            approved=body.approved,
            approver_label=body.approver_label,
            reason=body.reason,
            verified_user=user,
        )
        return _claim_out(claim)
    except NotHouseholdOwnerError as exc:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(exc)) from exc
    except claim_service.ClaimError as exc:
        raise _fail(exc) from exc


@router.post("/claims/{claim_id}/submit-simulated", response_model=ClaimOut)
def submit_claim(
    claim_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> ClaimOut:
    _claim_for(db, user, claim_id)
    try:
        return _claim_out(claim_service.submit_simulated(db, claim_id))
    except claim_service.ClaimError as exc:
        raise _fail(exc) from exc


@router.get("/claims/{claim_id}/approvals", response_model=list[DecisionOut])
def claim_approval_history(
    claim_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> list[DecisionOut]:
    _claim_for(db, user, claim_id)
    return [
        DecisionOut.model_validate(d, from_attributes=True)
        for d in list_decisions(db, claim_service.SUBJECT, str(claim_id))
    ]



class DocumentIn(BaseModel):
    provided: bool


class DocumentOut(BaseModel):
    key: str
    label: str
    provided: bool


@router.get("/claims/{claim_id}/documents", response_model=list[DocumentOut])
def claim_documents(
    claim_id: UUID, db: Session = Depends(get_db), user: User | None = Depends(optional_user)
) -> list[dict[str, Any]]:
    """Checklist of typical supporting documents (placeholder list, MV-8.2). No files stored."""
    return claim_service.document_checklist(_claim_for(db, user, claim_id))


@router.put("/claims/{claim_id}/documents/{key}", response_model=ClaimOut)
def set_claim_document(
    claim_id: UUID,
    key: str,
    body: DocumentIn,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> ClaimOut:
    _claim_for(db, user, claim_id)
    try:
        return _claim_out(claim_service.set_document(db, claim_id, key, body.provided))
    except claim_service.ClaimError as exc:
        raise _fail(exc) from exc


@router.get("/claims/{claim_id}/export")
def export_claim(
    claim_id: UUID,
    format: str = "text",
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
) -> Any:
    """Draft export as plain text (printable) or JSON. No PDF: that needs a new dependency."""
    claim = _claim_for(db, user, claim_id)
    if format == "json":
        return {
            **_claim_out(claim).model_dump(mode="json"),
            "documents": claim_service.document_checklist(claim),
        }
    if format != "text":
        raise HTTPException(422, "format must be 'text' or 'json'.")
    return PlainTextResponse(
        claim_service.export_text(claim),
        headers={"Content-Disposition": f'attachment; filename="claim-draft-{claim_id}.txt"'},
    )
