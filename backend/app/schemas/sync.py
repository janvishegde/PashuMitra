from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

MAX_SYNC_BATCH_SIZE = 50

SyncItemResultStatus = Literal[
    "accepted",
    "duplicate",
    "superseded",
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
