import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.auth import User
from app.models.consent import CONSENT_PURPOSES
from app.services import auth as auth_service
from app.services import consent as consent_service

members_router = APIRouter(prefix="/api/v1/households/{household_id}/members", tags=["households"])


class MemberIn(BaseModel):
    phone: str
    role: str


class MemberRoleOut(BaseModel):
    role: str


class MemberOut(BaseModel):
    user_id: uuid.UUID
    phone: str
    display_name: str | None
    role: str


def _require_owner(db: Session, user: User, household_id: uuid.UUID) -> None:
    if _member_role(db, user, household_id) != "owner":
        raise HTTPException(403, "Only the household owner can manage members.")


@members_router.get("", response_model=list[MemberOut])
def list_members(
    household_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[MemberOut]:
    from sqlalchemy import select

    from app.models.auth import HouseholdMember

    _require_owner(db, user, household_id)
    rows = db.execute(
        select(HouseholdMember, User)
        .join(User, User.user_id == HouseholdMember.user_id)
        .where(HouseholdMember.household_id == household_id)
    ).all()
    return [
        MemberOut(user_id=u.user_id, phone=u.phone, display_name=u.display_name, role=m.role)
        for m, u in rows
    ]


@members_router.post("", status_code=201, response_model=MemberRoleOut)
def add_member(
    household_id: uuid.UUID,
    body: MemberIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Owner adds a member or a paravet. A paravet sees nothing until the owner also grants
    the assisted_entry consent (provisional design, MV-11.2)."""
    _require_owner(db, user, household_id)
    try:
        member = auth_service.add_member(db, household_id, body.phone, body.role)
    except auth_service.AuthError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"role": member.role}


@members_router.delete("/{member_user_id}", status_code=204)
def remove_member(
    household_id: uuid.UUID,
    member_user_id: uuid.UUID,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> None:
    _require_owner(db, user, household_id)
    if not auth_service.remove_member(db, household_id, member_user_id):
        raise HTTPException(404, "No such member, or the owner cannot be removed.")


router = APIRouter(prefix="/api/v1/households/{household_id}/consents", tags=["consent"])


class ConsentIn(BaseModel):
    granted: bool


def _member_role(db: Session, user: User, household_id: uuid.UUID) -> str:
    role = auth_service.role_in_household(db, user, household_id)
    if role is None:
        raise HTTPException(403, "Not a member of this household.")
    return role


@router.get("")
def get_consents(
    household_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> dict[str, bool]:
    _member_role(db, user, household_id)
    return consent_service.list_consents(db, household_id)


@router.put("/{purpose}")
def put_consent(
    household_id: uuid.UUID,
    purpose: str,
    body: ConsentIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Only the household owner decides (ADR-019)."""
    if _member_role(db, user, household_id) != "owner":
        raise HTTPException(403, "Only the household owner can change consent.")
    if purpose not in CONSENT_PURPOSES:
        raise HTTPException(404, "Unknown consent purpose.")
    consent_service.set_consent(db, household_id, purpose, body.granted, user.user_id)
    if purpose == "photo_backup" and not body.granted:
        consent_service.purge_photo_backup(db, household_id)  # withdrawal deletes stored photos
    return consent_service.list_consents(db, household_id)
