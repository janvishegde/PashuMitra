from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.auth import optional_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.auth import User
from app.schemas.sync import SyncBatchRequest, SyncBatchResponse, VetPullResponse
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
