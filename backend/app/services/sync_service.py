"""Provisional server-side batch synchronization and idempotency service."""

import hashlib
import json
from typing import Any
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.animal import Animal
from app.models.case import Case
from app.models.sync_idempotency import SyncIdempotencyRecord
from app.schemas.sync import (
    MAX_SYNC_BATCH_SIZE,
    SyncBatchItemRequest,
    SyncBatchItemResult,
    SyncBatchRequest,
    SyncBatchResponse,
)

SUPPORTED_ACTIONS = frozenset({"animal.upsert", "case.upsert"})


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


def _upsert_animal(session: Session, item: SyncBatchItemRequest) -> None:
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

    existing = session.get(Animal, item.entity_id)
    if existing is None:
        session.add(
            Animal(
                animal_id=item.entity_id,
                household_id=household_id,
                species=species.strip(),
                name_or_label=name_or_label,
                gov_tag_id=gov_tag_id,
            )
        )
    else:
        existing.household_id = household_id
        existing.species = species.strip()
        existing.name_or_label = name_or_label
        existing.gov_tag_id = gov_tag_id


def _upsert_case(session: Session, item: SyncBatchItemRequest) -> None:
    payload = item.payload
    animal_id = _parse_uuid(payload.get("animal_id"), "animal_id")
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
    if existing is None:
        session.add(
            Case(
                case_id=item.entity_id,
                animal_id=animal_id,
                status=case_status.strip(),
                farmer_observations=observations.strip(),
                triage_metadata=triage_metadata,
                family_approval_status=approval_status.strip(),
            )
        )
    else:
        existing.animal_id = animal_id
        existing.status = case_status.strip()
        existing.farmer_observations = observations.strip()
        existing.triage_metadata = triage_metadata
        existing.family_approval_status = approval_status.strip()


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


def _process_single_item(
    session: Session, raw_item: dict[str, Any]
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

            if item.action_type == "animal.upsert":
                _upsert_animal(session, item)
            elif item.action_type == "case.upsert":
                _upsert_case(session, item)

            accepted_result = SyncBatchItemResult(
                queue_item_id=item.queue_item_id,
                idempotency_key=item.idempotency_key,
                status="accepted",
                entity_id=item.entity_id,
                message="Processed successfully.",
            )

            session.add(
                SyncIdempotencyRecord(
                    idempotency_key=item.idempotency_key,
                    queue_item_id=item.queue_item_id,
                    action_type=item.action_type,
                    entity_type=item.entity_type,
                    entity_id=item.entity_id,
                    request_hash=request_hash,
                    result_status="accepted",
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
    session: Session, batch: SyncBatchRequest
) -> SyncBatchResponse:
    """Process a batch of queued items independently with server-side idempotency."""
    if len(batch.items) > MAX_SYNC_BATCH_SIZE:
        raise SyncBatchTooLargeError(
            f"Batch size {len(batch.items)} exceeds maximum of {MAX_SYNC_BATCH_SIZE}."
        )

    results = [_process_single_item(session, raw) for raw in batch.items]
    session.commit()
    return SyncBatchResponse(
        batch_id=batch.batch_id,
        schema_version=batch.schema_version,
        results=results,
    )
