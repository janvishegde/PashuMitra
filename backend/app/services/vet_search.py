"""Nearest-vet discovery on PostGIS geography (BL-7.2)."""

from dataclasses import dataclass
from uuid import UUID

from geoalchemy2 import Geography, Geometry
from sqlalchemy import cast, func, select
from sqlalchemy.orm import Session

from app.models.vet import Vet

MAX_RADIUS_KM = 200.0


@dataclass(frozen=True)
class NearbyVet:
    vet_id: UUID
    name: str
    role: str
    contact_phone: str
    latitude: float
    longitude: float
    distance_km: float
    is_available: bool
    is_simulated: bool


def find_nearby_vets(
    session: Session,
    *,
    latitude: float,
    longitude: float,
    radius_km: float = 50.0,
    role: str | None = None,
    available_only: bool = True,
    limit: int = 10,
) -> list[NearbyVet]:
    """Vets within radius_km, nearest first. Distances are metres on the WGS84 spheroid / 1000."""
    origin = cast(func.ST_SetSRID(func.ST_MakePoint(longitude, latitude), 4326), Geography)
    metres = func.ST_Distance(Vet.location, origin)
    geom = cast(Vet.location, Geometry(geometry_type="POINT", srid=4326))

    query = (
        select(
            Vet,
            metres.label("metres"),
            func.ST_Y(geom).label("lat"),
            func.ST_X(geom).label("lon"),
        )
        .where(func.ST_DWithin(Vet.location, origin, radius_km * 1000.0))
        .order_by(metres, Vet.name)
        .limit(limit)
    )
    if available_only:
        query = query.where(Vet.is_available.is_(True))
    if role is not None:
        query = query.where(Vet.role == role)

    return [
        NearbyVet(
            vet_id=vet.vet_id,
            name=vet.name,
            role=vet.role,
            contact_phone=vet.contact_phone,
            latitude=float(lat),
            longitude=float(lon),
            distance_km=round(float(m) / 1000.0, 2),
            is_available=vet.is_available,
            is_simulated=vet.is_simulated,
        )
        for vet, m, lat, lon in session.execute(query).all()
    ]
