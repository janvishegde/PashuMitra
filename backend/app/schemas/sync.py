from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

MAX_SYNC_BATCH_SIZE = 50

SyncItemResultStatus = Literal[
    "accepted",
    "duplicate",
    "conflict",
    "retryable_error",
    "permanent_error",
]


class SyncBatchItemRequest(BaseModel):
    queue_item_id: UUID
    idempotency_key: str = Field(min_length=1, max_length=128)
    action_type: str = Field(min_length=1, max_length=64)
    entity_type: str = Field(min_length=1, max_length=32)
    entity_id: UUID
    payload: dict[str, Any]
    created_at: datetime
    # Version of the record the client last saw (0 or absent for a new record).
    base_version: int | None = Field(default=None, ge=0)


class SyncBatchRequest(BaseModel):
    batch_id: UUID
    schema_version: int = Field(default=1, ge=1)
    items: list[dict[str, Any]]


class SyncBatchItemResult(BaseModel):
    queue_item_id: UUID | None = None
    idempotency_key: str | None = None
    status: SyncItemResultStatus
    entity_id: UUID | None = None
    error_code: str | None = None
    message: str | None = None
    # Present on accepted results: the record's new version.
    version: int | None = None
    # Present on conflicts: nothing was applied; the client change is kept as a conflict.
    conflict_id: UUID | None = None
    server_version: int | None = None
    server_record: dict[str, Any] | None = None


class SyncBatchResponse(BaseModel):
    batch_id: UUID
    schema_version: int
    results: list[SyncBatchItemResult]


class VetPullItem(BaseModel):
    vet_id: UUID
    name: str
    role: str
    contact_phone: str
    latitude: float
    longitude: float
    is_available: bool
    is_simulated: bool


class VetPullResponse(BaseModel):
    vets: list[VetPullItem]


class PulledAnimal(BaseModel):
    animal_id: str
    household_id: str
    species: str
    name_or_label: str | None
    gov_tag_id: str | None
    breed: str | None = None
    sex: str | None = None
    birth_date: str | None = None
    deleted_at: str | None = None
    version: int
    created_at: str | None
    updated_at: str | None


class PulledCase(BaseModel):
    case_id: str
    animal_id: str
    status: str
    farmer_observations: str
    triage_metadata: dict[str, Any] | None
    family_approval_status: str
    version: int
    created_at: str | None
    updated_at: str | None


class PulledVaccination(BaseModel):
    record_id: str
    animal_id: str
    vaccine_name: str
    given_on: str | None
    next_due_on: str | None
    notes: str | None
    version: int
    created_at: str | None = None


class PulledBreeding(BaseModel):
    record_id: str
    animal_id: str
    event_type: str
    event_on: str | None
    notes: str | None
    version: int
    created_at: str | None = None


class PulledHealthEvent(BaseModel):
    record_id: str
    animal_id: str
    case_id: str | None
    event_type: str
    observed_on: str | None
    notes: str | None
    follow_up_on: str | None
    follow_up_done_on: str | None
    version: int
    created_at: str | None = None


class HouseholdRecordsResponse(BaseModel):
    household_id: str
    server_time: str
    incremental: bool
    animals: list[PulledAnimal]
    cases: list[PulledCase]
    vaccinations: list[PulledVaccination]
    breedings: list[PulledBreeding]
    health_events: list[PulledHealthEvent]
