from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.sync import SyncBatchRequest, SyncBatchResponse
from app.services.sync_service import SyncBatchTooLargeError, process_sync_batch

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])


@router.post("/batch", response_model=SyncBatchResponse)
def sync_batch(
    request: SyncBatchRequest,
    db: Session = Depends(get_db),
) -> SyncBatchResponse:
    """Receive a batch of offline queue items and return per-item sync results."""
    try:
        return process_sync_batch(db, request)
    except SyncBatchTooLargeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
