from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class AgentStartRequest(BaseModel):
    case_id: UUID
    objective: str = Field(min_length=1, max_length=500)
    requested_action_type: str = Field(min_length=1, max_length=80)
    urgent_warning_signs: bool = False
    clarification_needed: bool = False
    involves_money: bool = False
    involves_legal_commitment: bool = False
    involves_personal_data: bool = False
    retry_limit: int = Field(default=2, ge=0, le=5)
    # The vet the family picked. Recorded, asked first, and covered by the approval.
    vet_id: UUID | None = None
    # Optional position for nearest-vet ranking; used only with location_sharing consent.
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class AgentApprovalRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=64)
    approved: bool
    approver_label: str = Field(min_length=1, max_length=80)
    reason: str | None = Field(default=None, max_length=300)


class AgentOutcomeRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=64)
    outcome: Literal["success", "failure"]
    retryable: bool = False
    error_message: str | None = Field(default=None, max_length=500)


class AgentExternalResponseRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=64)
    response: Literal["vet_accepted", "vet_declined", "no_response"]
    note: str | None = Field(default=None, max_length=300)


class ActionHistoryEntry(BaseModel):
    state: str
    event: str
    action_id: str | None = None
    outcome: str
    is_simulated: bool
    timestamp: str


class AgentRunResponse(BaseModel):
    run_id: UUID
    case_id: UUID
    animal_id: UUID
    current_state: str
    objective: str
    planned_action: dict[str, Any] | None
    executed_action_ids: list[str]
    action_history: list[ActionHistoryEntry]
    approval_required: bool
    approval_status: str
    approved_action_id: str | None
    retry_count: int
    retry_limit: int
    external_response_status: str
    last_error: str | None
    context: dict[str, Any] | None = None
    created_at: datetime
    updated_at: datetime
