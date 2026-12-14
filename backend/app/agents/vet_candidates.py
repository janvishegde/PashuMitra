"""Which vets to try, nearest first (BL-7.7).

Location is used only when the household granted ``location_sharing`` and the caller sent a
position. Ranking needs PostGIS; on other databases (tests on SQLite) no candidates are found
and attempts stay unassigned, which the record states.
"""

from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.animal import Animal
from app.models.case import Case
from app.models.vet import Vet

MAX_CANDIDATES = 5


def vet_candidates(
    session: Session, case: Case, latitude: float | None, longitude: float | None
) -> dict[str, Any]:
    from app.services.consent import has_consent

    result: dict[str, Any] = {"vets": [], "location_used": False, "reason": None}
    if latitude is None or longitude is None:
        result["reason"] = "no_location_sent"
        return result
    animal = session.get(Animal, case.animal_id)
    if animal is None or not _consented(session, animal, has_consent):
        result["reason"] = "no_location_consent"
        return result
    if session.get_bind().dialect.name != "postgresql":
        result["reason"] = "postgis_unavailable"
        return result
    from app.services.vet_search import find_nearby_vets

    vets = find_nearby_vets(
        session, latitude=latitude, longitude=longitude, radius_km=100.0, limit=MAX_CANDIDATES
    )
    result["location_used"] = True
    result["vets"] = [
        {
            "vet_id": str(v.vet_id),
            "name": v.name,
            "distance_km": v.distance_km,
            "is_simulated": v.is_simulated,
        }
        for v in vets
    ]
    if not vets:
        result["reason"] = "no_vet_within_100km"
    return result


def vet_names(session: Session, ids: list[UUID]) -> dict[UUID, str]:
    """Names only, so this works without PostGIS functions."""
    if not ids:
        return {}
    rows = session.execute(select(Vet.vet_id, Vet.name).where(Vet.vet_id.in_(ids))).all()
    return {row.vet_id: row.name for row in rows}


def chosen_first(candidates: dict[str, Any], vet_id: UUID, name: str) -> dict[str, Any]:
    """The family's chosen vet is asked first; the nearest others follow."""
    rest = [v for v in candidates.get("vets", []) if v["vet_id"] != str(vet_id)]
    first = {"vet_id": str(vet_id), "name": name}
    return {**candidates, "vets": [first, *rest][:MAX_CANDIDATES]}


def _consented(session: Session, animal: Animal, has_consent: Any) -> bool:
    try:
        return bool(has_consent(session, animal.household_id, "location_sharing"))
    except Exception:  # consents table missing (old database or partial test schema)
        session.rollback()
        return False
