import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.auth import User
from app.models.household import Household
from app.models.role import Cooperative
from app.services import auth as auth_service

router = APIRouter(prefix="/api/v1", tags=["cooperatives"])


class CooperativeIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    district: str | None = Field(default=None, max_length=80)


class CooperativeOut(BaseModel):
    cooperative_id: uuid.UUID
    name: str
    district: str | None


class LinkIn(BaseModel):
    cooperative_id: uuid.UUID | None


@router.get("/cooperatives", response_model=list[CooperativeOut])
def list_cooperatives(db: Session = Depends(get_db)) -> list[Cooperative]:
    """Names only, so an owner can choose the cooperative their household shares counts with."""
    return list(db.scalars(select(Cooperative).order_by(Cooperative.name)).all())


@router.post("/cooperatives", response_model=CooperativeOut, status_code=201)
def create_cooperative(body: CooperativeIn, db: Session = Depends(get_db)) -> Cooperative:
    coop = Cooperative(name=body.name.strip(), district=body.district)
    db.add(coop)
    db.commit()
    return coop


@router.put("/households/{household_id}/cooperative", response_model=LinkIn)
def link_household(
    household_id: uuid.UUID,
    body: LinkIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> LinkIn:
    """The owner chooses to share this household's counts with a cooperative, or stops. A
    cooperative's staff see nothing about a household that has not chosen it."""
    if auth_service.role_in_household(db, user, household_id) != "owner":
        raise HTTPException(403, "Only the household owner can choose a cooperative.")
    if body.cooperative_id is not None and db.get(Cooperative, body.cooperative_id) is None:
        raise HTTPException(404, "No such cooperative.")
    household = db.get(Household, household_id)
    if household is None:
        raise HTTPException(404, "No such household.")
    household.cooperative_id = body.cooperative_id
    db.commit()
    return LinkIn(cooperative_id=household.cooperative_id)
