import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.auth import require_user_if_configured
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import User
from app.models.case import Case
from app.services import auth as auth_service
from app.services.case_summary import build_case_summary

router = APIRouter(prefix="/api/v1/cases", tags=["cases"])


@router.get("/{case_id}/summary")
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
