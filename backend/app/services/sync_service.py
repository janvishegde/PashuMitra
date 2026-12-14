"""Provisional server-side batch synchronization and idempotency service."""

import hashlib
import json
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.agents.orchestrator import CLOSED_CASE_STATUSES, stop_runs_for_closed_case
from app.models.animal import Animal
from app.models.animal_records import (
    BREEDING_EVENT_TYPES,
    HEALTH_EVENT_TYPES,
    BreedingRecord,
    HealthEvent,
    VaccinationRecord,
)
from app.models.auth import User
from app.models.case import Case
from app.models.sync_conflict import SyncConflict
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.schemas.sync import (
    MAX_SYNC_BATCH_SIZE,
    SyncBatchItemRequest,
    SyncBatchItemResult,
    SyncBatchRequest,
    SyncBatchResponse,
)
from app.services.households import ensure_household


@dataclass(frozen=True)
class HandlerOutcome:
    """Result of one handler. ``conflict`` means nothing was applied (ADR-015)."""

    applied: bool
    version: int
    conflict_id: UUID | None = None
    server_record: dict[str, Any] | None = None


def _animal_snapshot(a: Animal) -> dict[str, Any]:
    return {
        "animal_id": str(a.animal_id),
        "household_id": str(a.household_id),
        "species": a.species,
        "name_or_label": a.name_or_label,
        "gov_tag_id": a.gov_tag_id,
        "breed": a.breed,
        "sex": a.sex,
        "birth_date": a.birth_date.isoformat() if a.birth_date else None,
        "deleted_at": a.deleted_at.isoformat() if a.deleted_at else None,
        "version": a.version,
    }


def _case_snapshot(c: Case) -> dict[str, Any]:
    return {
        "case_id": str(c.case_id),
        "animal_id": str(c.animal_id),
        "status": c.status,
        "farmer_observations": c.farmer_observations,
        "triage_metadata": c.triage_metadata,
        "family_approval_status": c.family_approval_status,
        "version": c.version,
    }


_HISTORY_SKIP = {"version", "animal_id", "case_id", "household_id"}


def _record_history(
    session: Session,
    item: SyncBatchItemRequest,
    before: dict[str, Any] | None,
    user: User | None,
) -> None:
    """Append what an accepted change did (BL-3.12). Only animals and cases; never raises
    for a missing entity (the handler already validated it)."""
    from app.models.record_change import RecordChange

    if item.action_type in ("animal.upsert", "animal.delete"):
        entity = session.get(Animal, item.entity_id)
        if entity is None:
            return
        after, kind, animal_id, household_id = (
            _animal_snapshot(entity), "animal", entity.animal_id, entity.household_id,
        )
    elif item.action_type == "case.upsert":
        entity_case = session.get(Case, item.entity_id)
        animal = session.get(Animal, entity_case.animal_id) if entity_case else None
        if entity_case is None or animal is None:
            return
        after, kind, animal_id, household_id = (
            _case_snapshot(entity_case), "case", entity_case.animal_id, animal.household_id,
        )
    else:
        return
    keys = [k for k in after if k not in _HISTORY_SKIP]
    old = before or {}
    changes = {k: [old.get(k), after[k]] for k in keys if before is None or old.get(k) != after[k]}
    if before is not None and not changes:
        return  # accepted but nothing actually changed
    session.add(
        RecordChange(
            entity_type=kind,
            entity_id=item.entity_id,
            animal_id=animal_id,
            household_id=household_id,
            version=after["version"],
            kind=(
                "created"
                if before is None
                else "deleted"
                if item.action_type == "animal.delete"
                else "updated"
            ),
            changes=changes,
            changed_by=user.user_id if user is not None else None,
        )
    )


def _conflict(
    session: Session,
    item: SyncBatchItemRequest,
    server_version: int,
    snapshot: dict[str, Any] | None,
) -> HandlerOutcome:
    """Keep the rejected change whole and report the server's current state."""
    record = SyncConflict(
        entity_type=item.entity_type,
        entity_id=item.entity_id,
        queue_item_id=item.queue_item_id,
        base_version=item.base_version,
        server_version=server_version,
        client_payload=item.payload,
        server_snapshot=snapshot,
    )
    session.add(record)
    session.flush()
    return HandlerOutcome(False, server_version, record.conflict_id, snapshot)


def _version_matches(current: int | None, base: int | None) -> bool:
    """Create when the record is absent and the client claims no base; update only when the
    client's base equals the server's version. A missing base on an existing record is stale."""
    if current is None:
        return base in (None, 0)
    return base == current


class SyncBatchTooLargeError(ValueError):
    """Raised when a sync batch exceeds MAX_SYNC_BATCH_SIZE."""


class ItemValidationError(ValueError):
    """Raised when an item payload fails validation."""

    def __init__(self, error_code: str, message: str) -> None:
        super().__init__(message)
        self.error_code = error_code


def _parse_uuid(value: Any, field_name: str) -> UUID:
    if not value or not isinstance(value, str):
        raise ItemValidationError(
            "VALIDATION_ERROR", f"Field '{field_name}' must be a valid UUID."
        )
    try:
        return UUID(value)
    except ValueError as exc:
        raise ItemValidationError(
            "VALIDATION_ERROR", f"Field '{field_name}' must be a valid UUID."
        ) from exc


ANIMAL_SEXES = ("female", "male")


def _animal_details(payload: dict[str, Any]) -> dict[str, Any]:
    """The optional details that were sent. A field that is absent is left out, so a phone
    with an older app cannot blank what another phone recorded."""
    details: dict[str, Any] = {}
    if "breed" in payload:
        breed = payload["breed"]
        if breed is not None and (not isinstance(breed, str) or len(breed.strip()) > 80):
            raise ItemValidationError(
                "VALIDATION_ERROR", "Field 'breed' must be text of at most 80 characters."
            )
        details["breed"] = (breed or "").strip() or None
    if "sex" in payload:
        sex = payload["sex"]
        if sex is not None and sex not in ANIMAL_SEXES:
            raise ItemValidationError("VALIDATION_ERROR", "Field 'sex' must be female or male.")
        details["sex"] = sex
    if "birth_date" in payload:
        raw = payload["birth_date"]
        born = None
        if raw is not None:
            try:
                born = date.fromisoformat(raw)
            except (TypeError, ValueError) as exc:
                raise ItemValidationError(
                    "VALIDATION_ERROR", "Field 'birth_date' must be YYYY-MM-DD."
                ) from exc
            # One day of slack: the phone's local date can be ahead of the server's.
            if born > date.today() + timedelta(days=1) or born.year < 1970:
                raise ItemValidationError("VALIDATION_ERROR", "Field 'birth_date' is not possible.")
        details["birth_date"] = born
    return details


def _upsert_animal(session: Session, item: SyncBatchItemRequest) -> HandlerOutcome:
    payload = item.payload
    household_id = _parse_uuid(payload.get("household_id"), "household_id")
    species = payload.get("species")
    if not isinstance(species, str) or not species.strip():
        raise ItemValidationError(
            "VALIDATION_ERROR", "Field 'species' is required."
        )

    name_or_label = payload.get("name_or_label")
    if name_or_label is not None and not isinstance(name_or_label, str):
        raise ItemValidationError(
            "VALIDATION_ERROR", "Field 'name_or_label' must be a string."
        )

    gov_tag_id = payload.get("gov_tag_id")
    if gov_tag_id is not None and not isinstance(gov_tag_id, str):
        raise ItemValidationError(
            "VALIDATION_ERROR", "Field 'gov_tag_id' must be a string."
        )

    if isinstance(gov_tag_id, str):
        gov_tag_id = re.sub(r"[\s-]+", "", gov_tag_id).upper() or None
    if gov_tag_id is not None:
        clash = session.scalar(
            select(Animal.animal_id).where(
                Animal.gov_tag_id == gov_tag_id, Animal.animal_id != item.entity_id
            )
        )
        if clash is not None:
            raise ItemValidationError(
                "DUPLICATE_TAG", "Another animal already uses this tag number."
            )

    details = _animal_details(payload)
    existing = session.get(Animal, item.entity_id)
    if existing is not None and existing.deleted_at is not None:
        raise ItemValidationError("ANIMAL_DELETED", "This animal was deleted and cannot be edited.")
    if not _version_matches(existing.version if existing else None, item.base_version):
        if existing is None:
            return _conflict(session, item, 0, None)
        return _conflict(session, item, existing.version, _animal_snapshot(existing))
    ensure_household(session, household_id)
    if existing is None:
        session.add(
            Animal(
                animal_id=item.entity_id,
                household_id=household_id,
                species=species.strip(),
                name_or_label=name_or_label,
                gov_tag_id=gov_tag_id,
                version=1,
                **details,
            )
        )
        return HandlerOutcome(True, 1)
    existing.version += 1
    existing.household_id = household_id
    existing.species = species.strip()
    existing.name_or_label = name_or_label
    existing.gov_tag_id = gov_tag_id
    for field, value in details.items():
        setattr(existing, field, value)
    return HandlerOutcome(True, existing.version)


def _upsert_case(session: Session, item: SyncBatchItemRequest) -> HandlerOutcome:
    payload = item.payload
    animal_id = _parse_uuid(payload.get("animal_id"), "animal_id")
    _refuse_deleted(session, animal_id)
    observations = payload.get("farmer_observations")
    if not isinstance(observations, str) or not observations.strip():
        raise ItemValidationError(
            "VALIDATION_ERROR", "Field 'farmer_observations' is required."
        )

    if session.get(Animal, animal_id) is None:
        raise ItemValidationError(
            "ANIMAL_NOT_FOUND",
            "Referenced animal_id does not exist on the server.",
        )

    case_status = payload.get("status", "open")
    if not isinstance(case_status, str) or not case_status.strip():
        raise ItemValidationError(
            "VALIDATION_ERROR", "Field 'status' must be a non-empty string."
        )

    approval_status = payload.get("family_approval_status", "not_required")
    if not isinstance(approval_status, str) or not approval_status.strip():
        raise ItemValidationError(
            "VALIDATION_ERROR",
            "Field 'family_approval_status' must be a non-empty string.",
        )

    triage_metadata = payload.get("triage_metadata")
    if triage_metadata is not None and not isinstance(triage_metadata, dict):
        raise ItemValidationError(
            "VALIDATION_ERROR", "Field 'triage_metadata' must be an object."
        )

    existing = session.get(Case, item.entity_id)
    if not _version_matches(existing.version if existing else None, item.base_version):
        if existing is None:
            return _conflict(session, item, 0, None)
        return _conflict(session, item, existing.version, _case_snapshot(existing))
    area = _consented_area(session, animal_id, payload)
    if existing is None:
        session.add(
            Case(
                area_lat=area[0] if area else None,
                area_lon=area[1] if area else None,
                case_id=item.entity_id,
                animal_id=animal_id,
                status=case_status.strip(),
                farmer_observations=observations.strip(),
                triage_metadata=triage_metadata,
                family_approval_status=approval_status.strip(),
                version=1,
            )
        )
        return HandlerOutcome(True, 1)
    existing.version += 1
    existing.animal_id = animal_id
    existing.status = case_status.strip()
    existing.farmer_observations = observations.strip()
    # Absent fields keep what is stored, so closing a case cannot blank them.
    if "triage_metadata" in payload:
        existing.triage_metadata = triage_metadata
    existing.family_approval_status = approval_status.strip()
    if "latitude" in payload:
        existing.area_lat = area[0] if area else None
        existing.area_lon = area[1] if area else None
    if existing.status in CLOSED_CASE_STATUSES:
        stop_runs_for_closed_case(session, existing.case_id)
    return HandlerOutcome(True, existing.version)


def _consented_area(
    session: Session, animal_id: UUID, payload: dict[str, Any]
) -> tuple[float, float] | None:
    """Coarse case area, kept only if the household granted location_sharing (BL-7.3)."""
    from app.services.consent import coarse_area, has_consent_if_known

    area = coarse_area(payload.get("latitude"), payload.get("longitude"))
    if area is None:
        return None
    animal = session.get(Animal, animal_id)
    if animal is None or not has_consent_if_known(session, animal.household_id, "location_sharing"):
        return None
    return area


def _parse_optional_date(value: Any, field: str) -> date | None:
    return None if value is None else _parse_date(value, field)


def _parse_date(value: Any, field: str) -> date:
    if not isinstance(value, str):
        raise ItemValidationError("VALIDATION_ERROR", f"Field '{field}' must be a date.")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ItemValidationError(
            "VALIDATION_ERROR", f"Field '{field}' must be a date (YYYY-MM-DD)."
        ) from exc


def _optional_text(payload: dict[str, Any], field: str, limit: int) -> str | None:
    value = payload.get(field)
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > limit:
        raise ItemValidationError("VALIDATION_ERROR", f"Field '{field}' is invalid.")
    return value.strip() or None


def _refuse_deleted(session: Session, animal_id: UUID) -> None:
    animal = session.get(Animal, animal_id)
    if animal is not None and animal.deleted_at is not None:
        raise ItemValidationError("ANIMAL_DELETED", "This animal was deleted.")


def _require_animal(session: Session, payload: dict[str, Any]) -> UUID:
    animal_id = _parse_uuid(payload.get("animal_id"), "animal_id")
    _refuse_deleted(session, animal_id)
    if session.get(Animal, animal_id) is None:
        raise ItemValidationError(
            "ANIMAL_NOT_FOUND", "Referenced animal_id does not exist on the server."
        )
    return animal_id


def _upsert_vaccination(session: Session, item: SyncBatchItemRequest) -> HandlerOutcome:
    p = item.payload
    animal_id = _require_animal(session, p)
    name = p.get("vaccine_name")
    if not isinstance(name, str) or not name.strip() or len(name) > 120:
        raise ItemValidationError("VALIDATION_ERROR", "Field 'vaccine_name' is required.")
    given_on = _parse_date(p.get("given_on"), "given_on")
    next_due = _parse_optional_date(p.get("next_due_on"), "next_due_on")
    notes = _optional_text(p, "notes", 300)
    existing = session.get(VaccinationRecord, item.entity_id)
    if not _version_matches(existing.version if existing else None, item.base_version):
        snap = None if existing is None else {
            "vaccine_name": existing.vaccine_name, "given_on": str(existing.given_on),
            "next_due_on": str(existing.next_due_on) if existing.next_due_on else None,
            "notes": existing.notes, "version": existing.version}
        return _conflict(session, item, existing.version if existing else 0, snap)
    if existing is None:
        session.add(VaccinationRecord(
            record_id=item.entity_id, animal_id=animal_id, vaccine_name=name.strip(),
            given_on=given_on, next_due_on=next_due, notes=notes, version=1))
        return HandlerOutcome(True, 1)
    existing.version += 1
    existing.animal_id, existing.vaccine_name = animal_id, name.strip()
    existing.given_on, existing.next_due_on, existing.notes = given_on, next_due, notes
    return HandlerOutcome(True, existing.version)


def _upsert_breeding(session: Session, item: SyncBatchItemRequest) -> HandlerOutcome:
    p = item.payload
    animal_id = _require_animal(session, p)
    event_type = p.get("event_type")
    if event_type not in BREEDING_EVENT_TYPES:
        raise ItemValidationError(
            "VALIDATION_ERROR", f"Field 'event_type' must be one of {BREEDING_EVENT_TYPES}."
        )
    event_on = _parse_date(p.get("event_on"), "event_on")
    notes = _optional_text(p, "notes", 300)
    existing = session.get(BreedingRecord, item.entity_id)
    if not _version_matches(existing.version if existing else None, item.base_version):
        snap = None if existing is None else {
            "event_type": existing.event_type, "event_on": str(existing.event_on),
            "notes": existing.notes, "version": existing.version}
        return _conflict(session, item, existing.version if existing else 0, snap)
    if existing is None:
        session.add(BreedingRecord(
            record_id=item.entity_id, animal_id=animal_id, event_type=event_type,
            event_on=event_on, notes=notes, version=1))
        return HandlerOutcome(True, 1)
    existing.version += 1
    existing.animal_id, existing.event_type = animal_id, event_type
    existing.event_on, existing.notes = event_on, notes
    return HandlerOutcome(True, existing.version)


def _upsert_health(session: Session, item: SyncBatchItemRequest) -> HandlerOutcome:
    p = item.payload
    animal_id = _require_animal(session, p)
    event_type = p.get("event_type")
    if event_type not in HEALTH_EVENT_TYPES:
        raise ItemValidationError(
            "VALIDATION_ERROR", f"Field 'event_type' must be one of {HEALTH_EVENT_TYPES}."
        )
    observed_on = _parse_date(p.get("observed_on"), "observed_on")
    # One day of slack: the phone's local date can be ahead of the server's.
    if observed_on > date.today() + timedelta(days=1):
        raise ItemValidationError("VALIDATION_ERROR", "Field 'observed_on' is in the future.")
    follow_up_on = _parse_optional_date(p.get("follow_up_on"), "follow_up_on")
    if follow_up_on is not None and follow_up_on < observed_on:
        raise ItemValidationError("VALIDATION_ERROR", "A follow-up cannot be before the event.")
    case_id = None
    if p.get("case_id") is not None:
        case_id = _parse_uuid(p.get("case_id"), "case_id")
        case = session.get(Case, case_id)
        if case is None or case.animal_id != animal_id:
            raise ItemValidationError("CASE_NOT_FOUND", "That case is not for this animal.")
    values: dict[str, Any] = {
        "animal_id": animal_id,
        "case_id": case_id,
        "event_type": event_type,
        "observed_on": observed_on,
        "notes": _optional_text(p, "notes", 500),
        "follow_up_on": follow_up_on,
        "follow_up_done_on": _parse_optional_date(p.get("follow_up_done_on"), "follow_up_done_on"),
    }
    existing = session.get(HealthEvent, item.entity_id)
    if not _version_matches(existing.version if existing else None, item.base_version):
        if existing is None:
            return _conflict(session, item, 0, None)
        return _conflict(session, item, existing.version, _health_snapshot(existing))
    if existing is None:
        session.add(HealthEvent(record_id=item.entity_id, version=1, **values))
        return HandlerOutcome(True, 1)
    existing.version += 1
    for field, value in values.items():
        setattr(existing, field, value)
    return HandlerOutcome(True, existing.version)


def _health_snapshot(e: HealthEvent) -> dict[str, Any]:
    def iso(v: date | None) -> str | None:
        return v.isoformat() if v else None

    return {
        "animal_id": str(e.animal_id),
        "case_id": str(e.case_id) if e.case_id else None,
        "event_type": e.event_type,
        "observed_on": iso(e.observed_on),
        "notes": e.notes,
        "follow_up_on": iso(e.follow_up_on),
        "follow_up_done_on": iso(e.follow_up_done_on),
        "version": e.version,
    }


def _delete_animal(session: Session, item: SyncBatchItemRequest) -> HandlerOutcome:
    """Soft delete: keeps the row, its cases and history; frees the tag number."""
    existing = session.get(Animal, item.entity_id)
    if existing is None:
        raise ItemValidationError("ANIMAL_NOT_FOUND", "This animal does not exist on the server.")
    if existing.deleted_at is not None:
        return HandlerOutcome(True, existing.version)  # already deleted: nothing more to do
    if not _version_matches(existing.version, item.base_version):
        return _conflict(session, item, existing.version, _animal_snapshot(existing))
    existing.version += 1
    existing.deleted_at = datetime.now(UTC)
    existing.gov_tag_id = None
    return HandlerOutcome(True, existing.version)


ACTION_HANDLERS: dict[str, Callable[[Session, SyncBatchItemRequest], HandlerOutcome]] = {
    "animal.upsert": _upsert_animal,
    "animal.delete": _delete_animal,
    "case.upsert": _upsert_case,
    "vaccination.upsert": _upsert_vaccination,
    "breeding.upsert": _upsert_breeding,
    "health.upsert": _upsert_health,
}
SUPPORTED_ACTIONS = frozenset(ACTION_HANDLERS)


def _build_malformed_result(raw_item: dict[str, Any]) -> SyncBatchItemResult:
    raw_qid = raw_item.get("queue_item_id")
    parsed_qid: UUID | None = None
    if isinstance(raw_qid, str):
        try:
            parsed_qid = UUID(raw_qid)
        except ValueError:
            parsed_qid = None

    raw_idem = raw_item.get("idempotency_key")
    parsed_idem = raw_idem if isinstance(raw_idem, str) else None

    return SyncBatchItemResult(
        queue_item_id=parsed_qid,
        idempotency_key=parsed_idem,
        status="permanent_error",
        error_code="VALIDATION_ERROR",
        message="Queue item envelope failed validation.",
    )


def _compute_request_hash(item: SyncBatchItemRequest) -> str:
    canonical = json.dumps(
        {
            "action_type": item.action_type,
            "entity_type": item.entity_type,
            "entity_id": str(item.entity_id),
            "payload": item.payload,
            "base_version": item.base_version,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _duplicate_or_conflict_result(
    item: SyncBatchItemRequest,
    existing_idem: SyncIdempotencyRecord,
    request_hash: str,
) -> SyncBatchItemResult:
    if existing_idem.request_hash != request_hash:
        return SyncBatchItemResult(
            queue_item_id=item.queue_item_id,
            idempotency_key=item.idempotency_key,
            status="permanent_error",
            entity_id=item.entity_id,
            error_code="IDEMPOTENCY_CONFLICT",
            message="Idempotency key reused with a different payload.",
        )

    stored = existing_idem.response_payload
    if existing_idem.result_status == "conflict":
        # Never turn a conflict into "duplicate": the client must still see it.
        return SyncBatchItemResult.model_validate(stored)
    return SyncBatchItemResult(
        queue_item_id=item.queue_item_id,
        idempotency_key=item.idempotency_key,
        status="duplicate",
        entity_id=UUID(stored["entity_id"])
        if stored.get("entity_id")
        else item.entity_id,
        error_code=stored.get("error_code"),
        message="Previously processed idempotency_key.",
    )


def _history_before(session: Session, item: SyncBatchItemRequest) -> dict[str, Any] | None:
    if item.action_type in ("animal.upsert", "animal.delete"):
        existing = session.get(Animal, item.entity_id)
        return _animal_snapshot(existing) if existing else None
    if item.action_type == "case.upsert":
        existing_case = session.get(Case, item.entity_id)
        return _case_snapshot(existing_case) if existing_case else None
    return None


AnimalRecordModel = type[VaccinationRecord] | type[BreedingRecord] | type[HealthEvent]
RECORD_MODELS: dict[str, AnimalRecordModel] = {
    "vaccination.upsert": VaccinationRecord,
    "breeding.upsert": BreedingRecord,
    "health.upsert": HealthEvent,
}


def _authorize_item(session: Session, user: User, item: SyncBatchItemRequest) -> None:
    """A signed-in caller may only touch records of households they belong to (BL-11.2)."""
    from app.services.auth import role_in_household

    households: list[UUID | None] = []
    if item.action_type in ("animal.upsert", "animal.delete"):
        if item.action_type == "animal.upsert":
            households.append(_parse_uuid(item.payload.get("household_id"), "household_id"))
        existing = session.get(Animal, item.entity_id)
        households.append(existing.household_id if existing else None)
    elif item.action_type == "case.upsert":
        animal = session.get(Animal, _parse_uuid(item.payload.get("animal_id"), "animal_id"))
        households.append(animal.household_id if animal else None)
        existing_case = session.get(Case, item.entity_id)
        if existing_case is not None:
            owner_animal = session.get(Animal, existing_case.animal_id)
            households.append(owner_animal.household_id if owner_animal else None)
    elif item.action_type in RECORD_MODELS:
        animal = session.get(Animal, _parse_uuid(item.payload.get("animal_id"), "animal_id"))
        households.append(animal.household_id if animal else None)
        # Also the animal the record belongs to NOW, or anyone could take over a record by id.
        model = RECORD_MODELS[item.action_type]
        record_animal_id = session.scalar(
            select(model.animal_id).where(model.record_id == item.entity_id)
        )
        if record_animal_id is not None:
            current = session.get(Animal, record_animal_id)
            households.append(current.household_id if current else None)
    for household_id in households:
        if household_id is not None and role_in_household(session, user, household_id) is None:
            raise ItemValidationError(
                "FORBIDDEN", "You are not a member of this household."
            )


def _process_single_item(
    session: Session, raw_item: dict[str, Any], user: User | None = None
) -> SyncBatchItemResult:
    try:
        item = SyncBatchItemRequest.model_validate(raw_item)
    except ValidationError:
        return _build_malformed_result(raw_item)

    if item.action_type not in SUPPORTED_ACTIONS:
        return SyncBatchItemResult(
            queue_item_id=item.queue_item_id,
            idempotency_key=item.idempotency_key,
            status="permanent_error",
            entity_id=item.entity_id,
            error_code="UNSUPPORTED_ACTION",
            message=f"Unsupported action_type '{item.action_type}'.",
        )

    request_hash = _compute_request_hash(item)

    try:
        with session.begin_nested():
            existing_idem = session.get(
                SyncIdempotencyRecord, item.idempotency_key
            )
            if existing_idem is not None:
                return _duplicate_or_conflict_result(
                    item, existing_idem, request_hash
                )

            if user is not None:
                _authorize_item(session, user, item)
            before = _history_before(session, item)
            outcome = ACTION_HANDLERS[item.action_type](session, item)

            if outcome.applied:
                session.flush()
                _record_history(session, item, before, user)
                accepted_result = SyncBatchItemResult(
                    queue_item_id=item.queue_item_id,
                    idempotency_key=item.idempotency_key,
                    status="accepted",
                    entity_id=item.entity_id,
                    version=outcome.version,
                    message="Processed successfully.",
                )
            else:
                accepted_result = SyncBatchItemResult(
                    queue_item_id=item.queue_item_id,
                    idempotency_key=item.idempotency_key,
                    status="conflict",
                    entity_id=item.entity_id,
                    error_code="VERSION_CONFLICT",
                    message=(
                        "The record changed on the server. Your change was kept "
                        "as a conflict and was not applied."
                    ),
                    conflict_id=outcome.conflict_id,
                    server_version=outcome.version,
                    server_record=outcome.server_record,
                )

            session.add(
                SyncIdempotencyRecord(
                    idempotency_key=item.idempotency_key,
                    queue_item_id=item.queue_item_id,
                    action_type=item.action_type,
                    entity_type=item.entity_type,
                    entity_id=item.entity_id,
                    request_hash=request_hash,
                    result_status=accepted_result.status,
                    response_payload=accepted_result.model_dump(mode="json"),
                )
            )
            session.flush()
            return accepted_result

    except ItemValidationError as exc:
        return SyncBatchItemResult(
            queue_item_id=item.queue_item_id,
            idempotency_key=item.idempotency_key,
            status="permanent_error",
            entity_id=item.entity_id,
            error_code=exc.error_code,
            message=str(exc),
        )
    except IntegrityError:
        # Handle concurrent duplicate submission that raced past the initial read
        existing_idem = session.get(
            SyncIdempotencyRecord, item.idempotency_key
        )
        if existing_idem is not None:
            return _duplicate_or_conflict_result(
                item, existing_idem, request_hash
            )
        return SyncBatchItemResult(
            queue_item_id=item.queue_item_id,
            idempotency_key=item.idempotency_key,
            status="retryable_error",
            entity_id=item.entity_id,
            error_code="DATABASE_CONFLICT",
            message="Temporary database conflict; please retry.",
        )
    except SQLAlchemyError:
        return SyncBatchItemResult(
            queue_item_id=item.queue_item_id,
            idempotency_key=item.idempotency_key,
            status="retryable_error",
            entity_id=item.entity_id,
            error_code="DATABASE_ERROR",
            message="Temporary database error; please retry.",
        )


def process_sync_batch(
    session: Session, batch: SyncBatchRequest, user: User | None = None
) -> SyncBatchResponse:
    """Process a batch of queued items independently with server-side idempotency."""
    if len(batch.items) > MAX_SYNC_BATCH_SIZE:
        raise SyncBatchTooLargeError(
            f"Batch size {len(batch.items)} exceeds maximum of {MAX_SYNC_BATCH_SIZE}."
        )

    results = [_process_single_item(session, raw, user) for raw in batch.items]
    session.commit()
    return SyncBatchResponse(
        batch_id=batch.batch_id,
        schema_version=batch.schema_version,
        results=results,
    )


def list_vets_for_pull(session: Session) -> list[dict[str, Any]]:
    """Return the vet directory (id, contact, coordinates) for offline caching."""
    from geoalchemy2 import Geometry
    from sqlalchemy import cast, func, select

    from app.models.vet import Vet

    geom = cast(Vet.location, Geometry(geometry_type="POINT", srid=4326))
    rows = session.execute(
        select(Vet, func.ST_Y(geom).label("lat"), func.ST_X(geom).label("lon")).order_by(
            Vet.name
        )
    ).all()
    return [
        {
            "vet_id": vet.vet_id,
            "name": vet.name,
            "role": vet.role,
            "contact_phone": vet.contact_phone,
            "latitude": float(lat),
            "longitude": float(lon),
            "is_available": vet.is_available,
            "is_simulated": vet.is_simulated,
        }
        for vet, lat, lon in rows
    ]
