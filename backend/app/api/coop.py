from collections.abc import Sequence
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.auth import optional_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import User
from app.models.case import Case
from app.models.household import Household
from app.services import roles as roles_service


class CoopSummaryOut(BaseModel):
    animals_by_species: dict[str, int | None]
    cases_by_status: dict[str, int | None]
    min_group_size: int
    note: str


class OutbreakCell(BaseModel):
    lat: float
    lon: float
    cases: int
    urgent: int


class OutbreakOut(BaseModel):
    days: int
    cells: list[OutbreakCell]
    hidden_cells: int
    min_cases_per_cell: int
    note: str


router = APIRouter(prefix="/api/v1/coop", tags=["cooperative"])

MIN_GROUP_SIZE = 5  # groups smaller than this are suppressed so no household can be singled out
OUTBREAK_MIN_CASES = 3  # map cells with fewer cases are hidden


def coop_viewer(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> User | None:
    """Cooperative staff. Roles come from the database (and, for now, COOP_ADMIN_PHONES);
    cooperative-by-cooperative scoping arrives with the cooperative views (Phase 2)."""
    try:
        return roles_service.authorize_platform_role(db, user, settings, "cooperative_staff")
    except roles_service.AccessDenied as denied:
        raise HTTPException(denied.status_code, denied.message) from denied


@router.get("/summary", response_model=CoopSummaryOut)
def summary(
    user: User | None = Depends(coop_viewer),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> dict:
    """Aggregate counts only: no household ids, names, tags or locations. Small groups are
    reported as suppressed."""
    scope = roles_service.cooperative_scope(db, user, settings)
    animals = select(Animal.species, func.count()).where(Animal.deleted_at.is_(None))
    cases = select(Case.status, func.count()).join(Animal, Animal.animal_id == Case.animal_id)
    if scope is not None:  # a cooperative's staff see only households that chose it
        member = select(Household.household_id).where(Household.cooperative_id.in_(scope))
        animals = animals.where(Animal.household_id.in_(member))
        cases = cases.where(Animal.household_id.in_(member))
    animal_rows = db.execute(animals.group_by(Animal.species)).all()
    case_rows = db.execute(cases.group_by(Case.status)).all()

    def shown(rows: Sequence[Any]) -> dict[str, int | None]:
        return {k: (n if n >= MIN_GROUP_SIZE else None) for k, n in rows}

    return {
        "animals_by_species": shown(animal_rows),
        "cases_by_status": shown(case_rows),
        "min_group_size": MIN_GROUP_SIZE,
        "note": "Counts below the minimum group size are hidden (null).",
    }


@router.get("/outbreak", response_model=OutbreakOut)
def outbreak(
    days: int = 30,
    user: User | None = Depends(coop_viewer),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> dict:
    """Case counts per coarse area cell (about 11 km) for the last N days. Only cases whose
    household consented to location sharing have an area. Cells under the minimum are hidden.
    Not a disease map: these are farmer-reported cases, not diagnoses."""
    from datetime import UTC, datetime, timedelta

    if not 1 <= days <= 365:
        raise HTTPException(422, "days must be between 1 and 365.")
    since = datetime.now(UTC) - timedelta(days=days)
    query = select(Case.area_lat, Case.area_lon, Case.triage_metadata).where(
        Case.area_lat.is_not(None), Case.area_lon.is_not(None), Case.created_at >= since
    )
    scope = roles_service.cooperative_scope(db, user, settings)
    if scope is not None:
        member = select(Household.household_id).where(Household.cooperative_id.in_(scope))
        query = query.join(Animal, Animal.animal_id == Case.animal_id).where(
            Animal.household_id.in_(member)
        )
    rows = db.execute(query).all()
    cells: dict[tuple[float, float], dict[str, int]] = {}
    for lat, lon, meta in rows:
        cell = cells.setdefault((lat, lon), {"cases": 0, "urgent": 0})
        cell["cases"] += 1
        if isinstance(meta, dict) and meta.get("urgency") == "urgent":
            cell["urgent"] += 1
    shown = [
        {"lat": lat, "lon": lon, **c}
        for (lat, lon), c in sorted(cells.items())
        if c["cases"] >= OUTBREAK_MIN_CASES
    ]
    return {
        "days": days,
        "cells": shown,
        "hidden_cells": len(cells) - len(shown),
        "min_cases_per_cell": OUTBREAK_MIN_CASES,
        "note": "Farmer-reported cases by ~11 km area, with consent. Not diagnoses.",
    }
