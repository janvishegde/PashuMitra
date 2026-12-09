"""Which vets to try, nearest first (BL-7.7).

Location is used only when the household granted ``location_sharing`` and the caller sent a
position. Ranking needs PostGIS; on other databases (tests on SQLite) no candidates are found
and attempts stay unassigned, which the record states.
"""

from typing import Any

from sqlalchemy.orm import Session

from app.models.animal import Animal
from app.models.case import Case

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


def _consented(session: Session, animal: Animal, has_consent: Any) -> bool:
    try:
        return bool(has_consent(session, animal.household_id, "location_sharing"))
    except Exception:  # consents table missing (old database or partial test schema)
        session.rollback()
        return False
