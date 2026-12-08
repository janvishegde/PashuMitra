from typing import Any

from sqlalchemy.orm import Session

from app.models.animal import Animal
from app.models.case import Case
from app.services.consent import has_consent


def build_case_summary(
    db: Session, case: Case, location: dict[str, float] | None = None
) -> dict[str, Any]:
    """A summary for a vet (BL-7.4). Always: animal, farmer-reported observations, triage
    metadata. Location is included only if the household consented (location_sharing) and the
    caller supplied it. No diagnosis or prescription text is ever generated here."""
    animal = db.get(Animal, case.animal_id)
    summary: dict[str, Any] = {
        "case_id": str(case.case_id),
        "status": case.status,
        "animal": {
            "species": animal.species if animal else None,
            "name_or_label": animal.name_or_label if animal else None,
        },
        "farmer_observations": case.farmer_observations,
        "triage": case.triage_metadata,
        "location": None,
        "location_note": "Location not shared (no consent or none provided).",
        "disclaimer": "Reported by the farmer. Not a diagnosis.",
    }
    if animal and location and has_consent(db, animal.household_id, "location_sharing"):
        summary["location"] = {"latitude": location["latitude"], "longitude": location["longitude"]}
        summary["location_note"] = "Shared with household consent."
    return summary
