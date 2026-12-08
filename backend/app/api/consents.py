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
    return consent_service.list_consents(db, household_id)
