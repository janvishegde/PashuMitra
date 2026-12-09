import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import optional_user, require_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.auth import User
from app.schemas.sync import (
    HouseholdRecordsResponse,
    SyncBatchRequest,
    SyncBatchResponse,
    VetPullResponse,
)
from app.services.sync_service import (
    SyncBatchTooLargeError,
    list_vets_for_pull,
    process_sync_batch,
)

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])


@router.post("/batch", response_model=SyncBatchResponse)
def sync_batch(
    request: SyncBatchRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> SyncBatchResponse:
    """Receive a batch of offline queue items and return per-item sync results."""
    if user is None and settings.require_auth:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in to sync.")
    try:
        return process_sync_batch(db, request, user)
    except SyncBatchTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


@router.get("/vets", response_model=VetPullResponse)
def pull_vets(db: Session = Depends(get_db)) -> VetPullResponse:
    """Vet directory for offline caching. Animals/cases pull awaits auth (BL-11.2)."""
    return VetPullResponse.model_validate({"vets": list_vets_for_pull(db)})


@router.get("/households/{household_id}/records", response_model=HouseholdRecordsResponse)
def pull_household_records(
    household_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> dict[str, Any]:
    """Everything a member's phone should hold for one household (BL-2.4): animals, cases,
    vaccination and breeding records, each with its server version. A full snapshot, not a
    cursor: households are small. Members only."""
    from app.models.animal import Animal
    from app.models.animal_records import BreedingRecord, VaccinationRecord
    from app.models.case import Case
    from app.services.auth import role_in_household

    if role_in_household(db, user, household_id) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You are not a member of this household.")
    animals = db.scalars(select(Animal).where(Animal.household_id == household_id)).all()
    ids = [a.animal_id for a in animals]

    def iso(v: Any) -> Any:
        return v.isoformat() if v is not None else None

    cases = db.scalars(select(Case).where(Case.animal_id.in_(ids))).all() if ids else []
    vaccs = (
        db.scalars(select(VaccinationRecord).where(VaccinationRecord.animal_id.in_(ids))).all()
        if ids
        else []
    )
    breeds = (
        db.scalars(select(BreedingRecord).where(BreedingRecord.animal_id.in_(ids))).all()
        if ids
        else []
    )
    return {
        "household_id": str(household_id),
        "animals": [
            {
                "animal_id": str(a.animal_id), "household_id": str(a.household_id),
                "species": a.species, "name_or_label": a.name_or_label,
                "gov_tag_id": a.gov_tag_id, "version": a.version,
                "created_at": iso(a.created_at), "updated_at": iso(a.updated_at),
            }
            for a in animals
        ],
        "cases": [
            {
                "case_id": str(c.case_id), "animal_id": str(c.animal_id), "status": c.status,
                "farmer_observations": c.farmer_observations,
                "triage_metadata": c.triage_metadata,
                "family_approval_status": c.family_approval_status, "version": c.version,
                "created_at": iso(c.created_at), "updated_at": iso(c.updated_at),
            }
            for c in cases
        ],
        "vaccinations": [
            {
                "record_id": str(v.record_id), "animal_id": str(v.animal_id),
                "vaccine_name": v.vaccine_name, "given_on": iso(v.given_on),
                "next_due_on": iso(v.next_due_on), "notes": v.notes, "version": v.version,
            }
            for v in vaccs
        ],
        "breedings": [
            {
                "record_id": str(b.record_id), "animal_id": str(b.animal_id),
                "event_type": b.event_type, "event_on": iso(b.event_on), "notes": b.notes,
                "version": b.version,
            }
            for b in breeds
        ],
    }
