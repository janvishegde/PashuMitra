from collections.abc import Sequence
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.auth import optional_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import User
from app.models.case import Case

router = APIRouter(prefix="/api/v1/coop", tags=["cooperative"])

MIN_GROUP_SIZE = 5  # groups smaller than this are suppressed so no household can be singled out


def coop_viewer(
    user: User | None = Depends(optional_user), settings: Settings = Depends(get_settings)
) -> User | None:
    """Cooperative staff, by phone allow-list (COOP_ADMIN_PHONES). Open only in development
    with REQUIRE_AUTH off; roles are undecided (MV-11.2)."""
    allowed = {p.strip() for p in settings.coop_admin_phones.split(",") if p.strip()}
    if not allowed:
        if settings.require_auth:
            raise HTTPException(403, "No cooperative viewers are configured.")
        return user
    if user is None:
        raise HTTPException(401, "Please sign in.")
    if user.phone not in allowed:
        raise HTTPException(403, "Cooperative access only.")
    return user


@router.get("/summary")
def summary(_: User | None = Depends(coop_viewer), db: Session = Depends(get_db)) -> dict:
    """Aggregate counts only: no household ids, names, tags or locations. Small groups are
    reported as suppressed."""
    animal_rows = db.execute(select(Animal.species, func.count()).group_by(Animal.species)).all()
    case_rows = db.execute(select(Case.status, func.count()).group_by(Case.status)).all()

    def shown(rows: Sequence[Any]) -> dict[str, int | None]:
        return {k: (n if n >= MIN_GROUP_SIZE else None) for k, n in rows}

    return {
        "animals_by_species": shown(animal_rows),
        "cases_by_status": shown(case_rows),
        "min_group_size": MIN_GROUP_SIZE,
        "note": "Counts below the minimum group size are hidden (null).",
    }
