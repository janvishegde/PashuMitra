import uuid
from datetime import UTC, datetime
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
    household_id: uuid.UUID,
    since: datetime | None = None,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """What a member's phone should hold for one household (BL-2.4): animals, cases,
    vaccination and breeding records, each with its server version. Members only.

    Without `since` this is the full set. With `since` (the `server_time` of the previous
    pull) only rows changed at or after it are returned. `server_time` is read BEFORE the
    queries, so a change committed while we read is sent again next time rather than missed;
    re-sending is harmless because the phone applies only newer versions. Records are never
    deleted on the server, so there is nothing to remove locally."""
    server_time = datetime.now(UTC)
    from app.models.animal import Animal
    from app.models.animal_records import BreedingRecord, HealthEvent, VaccinationRecord
    from app.models.case import Case
    from app.services.auth import role_in_household

    if role_in_household(db, user, household_id) is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You are not a member of this household.")
    cutoff = since if since is None or since.tzinfo else since.replace(tzinfo=UTC)
    animal_q = select(Animal).where(Animal.household_id == household_id)
    if cutoff is not None:
        animal_q = animal_q.where(Animal.updated_at >= cutoff)
    animals = db.scalars(animal_q).all()
    # Cases and records of ANY animal in the household can have changed, not only changed animals.
    ids = list(db.scalars(select(Animal.animal_id).where(Animal.household_id == household_id)))

    def iso(v: Any) -> Any:
        return v.isoformat() if v is not None else None

    def changed(model: Any, key: Any) -> list[Any]:
        if not ids:
            return []
        query = select(model).where(key.in_(ids))
        if cutoff is not None:
            query = query.where(model.updated_at >= cutoff)
        return list(db.scalars(query).all())

    cases = changed(Case, Case.animal_id)
    vaccs = changed(VaccinationRecord, VaccinationRecord.animal_id)
    breeds = changed(BreedingRecord, BreedingRecord.animal_id)
    events = changed(HealthEvent, HealthEvent.animal_id)
    return {
        "household_id": str(household_id),
        "server_time": server_time.isoformat(),
        "incremental": cutoff is not None,
        "animals": [
            {
                "animal_id": str(a.animal_id), "household_id": str(a.household_id),
                "species": a.species, "name_or_label": a.name_or_label,
                "gov_tag_id": a.gov_tag_id, "version": a.version,
                "breed": a.breed, "sex": a.sex, "birth_date": iso(a.birth_date),
                "deleted_at": iso(a.deleted_at),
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
                "created_at": iso(v.created_at),
            }
            for v in vaccs
        ],
        "breedings": [
            {
                "record_id": str(b.record_id), "animal_id": str(b.animal_id),
                "event_type": b.event_type, "event_on": iso(b.event_on), "notes": b.notes,
                "version": b.version, "created_at": iso(b.created_at),
            }
            for b in breeds
        ],
        "health_events": [
            {
                "record_id": str(e.record_id), "animal_id": str(e.animal_id),
                "case_id": str(e.case_id) if e.case_id else None, "event_type": e.event_type,
                "observed_on": iso(e.observed_on), "notes": e.notes,
                "follow_up_on": iso(e.follow_up_on),
                "follow_up_done_on": iso(e.follow_up_done_on), "version": e.version,
                "created_at": iso(e.created_at),
            }
            for e in events
        ],
    }
