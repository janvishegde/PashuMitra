"""Read-only edit history for an animal and its cases (BL-3.12)."""

import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import User
from app.models.record_change import RecordChange
from app.services import auth as auth_service

router = APIRouter(prefix="/api/v1/animals", tags=["history"])

MAX_HISTORY = 200


class ChangeOut(BaseModel):
    change_id: uuid.UUID
    entity_type: str
    entity_id: uuid.UUID
    version: int
    kind: str
    changes: dict[str, Any]
    changed_by: str | None
    created_at: datetime


def _who(user: User | None) -> str | None:
    if user is None:
        return None
    return user.display_name or f"…{user.phone[-4:]}"


@router.get("/{animal_id}/history", response_model=list[ChangeOut])
def animal_history(
    animal_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[ChangeOut]:
    """Newest first, at most 200 entries. Members of the animal's household only."""
    animal = db.get(Animal, animal_id)
    if animal is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Animal not found.")
    if auth_service.role_in_household(db, user, animal.household_id) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You are not a member of this household.")
    rows = db.execute(
        select(RecordChange, User)
        .outerjoin(User, User.user_id == RecordChange.changed_by)
        .where(RecordChange.animal_id == animal_id)
        .order_by(RecordChange.created_at.desc(), RecordChange.version.desc())
        .limit(MAX_HISTORY)
    ).all()
    return [
        ChangeOut(
            change_id=c.change_id,
            entity_type=c.entity_type,
            entity_id=c.entity_id,
            version=c.version,
            kind=c.kind,
            changes=c.changes,
            changed_by=_who(u),
            created_at=c.created_at,
        )
        for c, u in rows
    ]
