from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.sync import VetPullItem
from app.services.vet_search import MAX_RADIUS_KM, find_nearby_vets

router = APIRouter(prefix="/api/v1/vets", tags=["vets"])


class NearbyVetItem(VetPullItem):
    distance_km: float


class NearbyVetsResponse(BaseModel):
    vets: list[NearbyVetItem]


@router.get("/nearby", response_model=NearbyVetsResponse)
def nearby_vets(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius_km: float = Query(default=50.0, gt=0, le=MAX_RADIUS_KM),
    role: Literal["veterinarian", "paravet"] | None = None,
    available_only: bool = True,
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
) -> NearbyVetsResponse:
    """Vets near a point, nearest first. The caller's location is not stored or logged."""
    found = find_nearby_vets(
        db,
        latitude=lat,
        longitude=lon,
        radius_km=radius_km,
        role=role,
        available_only=available_only,
        limit=limit,
    )
    return NearbyVetsResponse.model_validate(
        {"vets": [{**v.__dict__} for v in found]}
    )
