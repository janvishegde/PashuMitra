"""Consented backup of animal reference photos (BL-3.6 follow-up).

Photos reach the server only if the household owner turned on `photo_backup`. Withdrawing that
consent deletes the household's stored photos. Raw bytes, no multipart, no new dependency.
"""

import hashlib
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.animal import Animal
from app.models.animal_photo import AnimalPhoto
from app.models.auth import User
from app.services import auth as auth_service
from app.services.consent import has_consent

router = APIRouter(prefix="/api/v1/photos", tags=["photos"])

MAX_PHOTO_BYTES = 3 * 1024 * 1024  # same limit as the phone enforces


class PhotoOut(BaseModel):
    photo_id: uuid.UUID
    animal_id: uuid.UUID
    content_type: str
    size_bytes: int
    sha256: str
    created_at: datetime
    status: str = "stored"  # stored | duplicate


def sniff_image_type(data: bytes) -> str | None:
    """The real type from the file's first bytes, never the client's claim."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _out(photo: AnimalPhoto, state: str = "stored") -> PhotoOut:
    return PhotoOut(
        photo_id=photo.photo_id,
        animal_id=photo.animal_id,
        content_type=photo.content_type,
        size_bytes=photo.size_bytes,
        sha256=photo.sha256,
        created_at=photo.created_at,
        status=state,
    )


def _member(db: Session, user: User, household_id: uuid.UUID) -> str:
    role = auth_service.role_in_household(db, user, household_id)
    if role is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You are not a member of this household.")
    return role


async def _read_limited(request: Request) -> bytes:
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_PHOTO_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Photo is too big.")
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > MAX_PHOTO_BYTES:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Photo is too big.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.put("/{photo_id}", response_model=PhotoOut)
async def upload_photo(
    photo_id: uuid.UUID,
    animal_id: uuid.UUID,
    request: Request,
    response: Response,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> PhotoOut:
    """Idempotent by photo_id: sending the same bytes again returns `duplicate`; different
    bytes under an existing id are refused (409)."""
    animal = db.get(Animal, animal_id)
    if animal is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Animal not found.")
    _member(db, user, animal.household_id)
    if not has_consent(db, animal.household_id, "photo_backup"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "NO_CONSENT: photo backup is not allowed.")
    data = await _read_limited(request)
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Empty upload.")
    content_type = sniff_image_type(data)
    if content_type is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only JPEG, PNG or WebP.")
    digest = hashlib.sha256(data).hexdigest()
    existing = db.get(AnimalPhoto, photo_id)
    if existing is not None:
        if existing.household_id != animal.household_id or existing.sha256 != digest:
            raise HTTPException(status.HTTP_409_CONFLICT, "This photo id is already used.")
        return _out(existing, "duplicate")
    photo = AnimalPhoto(
        photo_id=photo_id,
        animal_id=animal_id,
        household_id=animal.household_id,
        content_type=content_type,
        size_bytes=len(data),
        sha256=digest,
        data=data,
        uploaded_by=user.user_id,
    )
    db.add(photo)
    db.commit()
    db.refresh(photo)
    response.status_code = status.HTTP_201_CREATED
    return _out(photo)


@router.get("", response_model=list[PhotoOut])
def list_photos(
    animal_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[PhotoOut]:
    animal = db.get(Animal, animal_id)
    if animal is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Animal not found.")
    _member(db, user, animal.household_id)
    rows = db.scalars(
        select(AnimalPhoto)
        .where(AnimalPhoto.animal_id == animal_id)
        .order_by(AnimalPhoto.created_at)
    )
    return [_out(p) for p in rows]


def _photo_for(db: Session, user: User, photo_id: uuid.UUID) -> AnimalPhoto:
    photo = db.get(AnimalPhoto, photo_id)
    if photo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found.")
    _member(db, user, photo.household_id)
    return photo


@router.get("/{photo_id}")
def download_photo(
    photo_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> Response:
    photo = _photo_for(db, user, photo_id)
    return Response(
        content=photo.data,
        media_type=photo.content_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{photo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photo(
    photo_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> None:
    photo = _photo_for(db, user, photo_id)
    if _member(db, user, photo.household_id) != "owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the household owner can delete.")
    db.delete(photo)
    db.commit()
