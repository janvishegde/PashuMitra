import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import require_user_if_configured
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import User
from app.models.case import Case
from app.services import auth as auth_service
from app.services.case_summary import build_case_summary
from app.services.case_timeline import build_case_timeline

router = APIRouter(prefix="/api/v1/cases", tags=["cases"])


class SummaryAnimal(BaseModel):
    species: str | None
    name_or_label: str | None


class SummaryLocation(BaseModel):
    latitude: float
    longitude: float


class CaseSummaryOut(BaseModel):
    case_id: str
    status: str
    animal: SummaryAnimal
    farmer_observations: str
    triage: dict[str, Any] | None
    location: SummaryLocation | None
    location_note: str
    disclaimer: str


class TimelineEvent(BaseModel):
    at: str
    kind: str
    vet_name: str | None
    by: str | None
    verified: bool | None
    simulated: bool
    text: str | None = None


class CaseTimelineOut(BaseModel):
    case_id: str
    state: str
    run_id: str | None
    action_id: str | None
    events: list[TimelineEvent]


@router.get("/{case_id}/timeline", response_model=CaseTimelineOut)
def case_timeline(
    case_id: uuid.UUID,
    user: User | None = Depends(require_user_if_configured),
    db: Session = Depends(get_db),
) -> dict:
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(404, "Case not found.")
    animal = db.get(Animal, case.animal_id)
    if user is not None and animal is not None:
        if auth_service.role_in_household(db, user, animal.household_id) is None:
            raise HTTPException(403, "Not a member of this household.")
    return build_case_timeline(db, case)


@router.get("/{case_id}/summary", response_model=CaseSummaryOut)
def case_summary(
    case_id: uuid.UUID,
    latitude: float | None = None,
    longitude: float | None = None,
    user: User | None = Depends(require_user_if_configured),
    db: Session = Depends(get_db),
) -> dict:
    case = db.get(Case, case_id)
    if case is None:
        raise HTTPException(404, "Case not found.")
    animal = db.get(Animal, case.animal_id)
    if user is not None and animal is not None:
        if auth_service.role_in_household(db, user, animal.household_id) is None:
            raise HTTPException(403, "Not a member of this household.")
    location = (
        {"latitude": latitude, "longitude": longitude}
        if latitude is not None and longitude is not None
        else None
    )
    return build_case_summary(db, case, location)
