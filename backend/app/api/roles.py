import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.core.permissions import GRANTED_ONLY_ROLES
from app.db.session import get_db
from app.models.auth import User
from app.models.role import Cooperative, RoleAudit, UserRole
from app.models.vet import Vet
from app.services import role_forms
from app.services import roles as roles_service

router = APIRouter(prefix="/api/v1/roles", tags=["roles"])


class FieldOut(BaseModel):
    key: str
    required: bool
    max_length: int
    choices: list[str] | None


class FormOut(BaseModel):
    role: str
    fields: list[FieldOut]


class FormsOut(BaseModel):
    notice_version: str
    forms: list[FormOut]
    reserved: list[str]


class RoleRequestIn(BaseModel):
    role: str = Field(min_length=1, max_length=24)
    details: dict[str, str] = Field(default_factory=dict)
    accepted_notice: bool


class RoleOut(BaseModel):
    role_id: uuid.UUID
    role: str
    status: str
    scope_type: str | None
    scope_id: uuid.UUID | None
    details: dict[str, Any] | None
    note: str | None
    created_at: datetime


class PendingRoleOut(RoleOut):
    user_id: uuid.UUID
    phone: str
    display_name: str | None


class DecisionIn(BaseModel):
    approve: bool
    note: str | None = Field(default=None, max_length=200)
    cooperative_id: uuid.UUID | None = None
    vet_id: uuid.UUID | None = None


class AuditOut(BaseModel):
    at: datetime
    actor_user_id: uuid.UUID | None
    target_user_id: uuid.UUID
    role: str
    action: str
    source: str
    detail: str | None


def _role_out(row: UserRole) -> RoleOut:
    return RoleOut.model_validate(row, from_attributes=True)


def _error(exc: roles_service.RoleError) -> HTTPException:
    status = {"NOT_FOUND": 404, "NOT_PENDING": 409}
    return HTTPException(status.get(exc.code, 400), str(exc))


@router.get("/forms", response_model=FormsOut)
def forms() -> FormsOut:
    """What each requestable role asks for, so the app never keeps its own copy."""
    return FormsOut(
        notice_version=role_forms.NOTICE_VERSION,
        reserved=list(role_forms.RESERVED),
        forms=[
            FormOut(
                role=role,
                fields=[
                    FieldOut(
                        key=f.key, required=f.required, max_length=f.max_length,
                        choices=list(f.choices) if f.choices else None,
                    )
                    for f in fields
                ],
            )
            for role, fields in role_forms.FORMS.items()
            if role not in GRANTED_ONLY_ROLES
        ],
    )


@router.get("/mine", response_model=list[RoleOut])
def mine(user: User = Depends(require_user), db: Session = Depends(get_db)) -> list[RoleOut]:
    rows = db.scalars(
        select(UserRole).where(UserRole.user_id == user.user_id).order_by(UserRole.created_at)
    ).all()
    return [_role_out(r) for r in rows]


@router.post("/requests", response_model=RoleOut, status_code=201)
def request_role(
    body: RoleRequestIn, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> RoleOut:
    """Ask for a role. It gives no access until an operator verifies the person."""
    if not body.accepted_notice:
        raise HTTPException(400, "Accept the privacy notice to continue.")
    try:
        details = role_forms.validate_details(body.role, body.details)
        row = roles_service.request_role(
            db, user, body.role, details=details, notice_version=role_forms.NOTICE_VERSION
        )
    except roles_service.RoleError as exc:
        raise _error(exc) from exc
    return _role_out(row)


@router.get("/requests", response_model=list[PendingRoleOut])
def pending_requests(db: Session = Depends(get_db)) -> list[PendingRoleOut]:
    """For the operator: who is waiting to be verified, and what they told us."""
    rows = db.execute(
        select(UserRole, User)
        .join(User, User.user_id == UserRole.user_id)
        .where(UserRole.status == roles_service.PENDING)
        .order_by(UserRole.created_at)
    ).all()
    return [
        PendingRoleOut(
            **_role_out(r).model_dump(),
            user_id=u.user_id,
            phone=u.phone,
            display_name=u.display_name,
        )
        for r, u in rows
    ]


@router.post("/{role_id}/decision", response_model=RoleOut)
def decide(
    role_id: uuid.UUID,
    body: DecisionIn,
    operator: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> RoleOut:
    """Approve or reject. Approving a cooperative member needs the cooperative, and approving
    a vet needs the directory entry that is theirs, so what they see is tied to them."""
    row = db.get(UserRole, role_id)
    if row is None:
        raise HTTPException(404, "No such role request.")
    if row.user_id == operator.user_id:
        raise HTTPException(403, "You cannot decide your own request.")
    scope_id: uuid.UUID | None = None
    scope_type: str | None = None
    vet = None
    if body.approve and row.role == "cooperative_staff":
        if body.cooperative_id is None or db.get(Cooperative, body.cooperative_id) is None:
            raise HTTPException(400, "Choose the cooperative this person works for.")
        scope_id, scope_type = body.cooperative_id, "cooperative"
    if body.approve and row.role == "vet":
        if body.vet_id is None:
            raise HTTPException(400, "Choose the directory entry that is this vet.")
        vet = db.execute(
            select(Vet.vet_id, Vet.user_id).where(Vet.vet_id == body.vet_id)
        ).first()
        if vet is None or (vet.user_id is not None and vet.user_id != row.user_id):
            raise HTTPException(400, "That directory entry is missing or already linked.")
    try:
        row = roles_service.decide_role(
            db, role_id, approve=body.approve, actor=operator, note=body.note,
            scope_id=scope_id, scope_type=scope_type,
        )
    except roles_service.RoleError as exc:
        raise _error(exc) from exc
    if vet is not None:
        db.execute(update(Vet).where(Vet.vet_id == vet.vet_id).values(user_id=row.user_id))
        db.commit()
    return _role_out(row)


@router.get("/audit", response_model=list[AuditOut])
def audit(limit: int = 100, db: Session = Depends(get_db)) -> list[AuditOut]:
    """For the operator: the history of who was given, refused or lost a role."""
    rows = db.scalars(
        select(RoleAudit).order_by(RoleAudit.at.desc()).limit(max(1, min(limit, 500)))
    ).all()
    return [AuditOut.model_validate(r, from_attributes=True) for r in rows]
