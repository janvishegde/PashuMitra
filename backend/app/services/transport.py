"""Moving animals when a household has no vehicle (Phase 3).

Rules that matter and are enforced here, not in the screens:

* Nothing reaches a driver until the household owner approves (ADR-019); the approval is bound
  to the pickup place and phone it shares.
* Drivers are found by distance from the pickup, never further than the configured maximum.
  Only verified drivers who are available and have shared a coarse place are found.
* A driver sees only a distance and an animal count until they accept. The pickup place and the
  household's phone go to the one driver who wins.
* Acceptance is a conditional update on the request's version: the first to accept wins and
  everyone else is withdrawn, however many accept at once.
* No fares and no payment. A call list of drivers who agreed to be listed is the fallback.
* Offers are SIMULATED: nobody is messaged. Urgent vet escalation does not use this at all.
"""

import math
import uuid
from datetime import UTC, datetime
from typing import Any, NamedTuple, cast

from sqlalchemy import CursorResult, select, update
from sqlalchemy.orm import Session

from app.models.approval import Approval
from app.models.auth import User
from app.models.role import UserRole
from app.models.transport import DriverProfile, TransportOffer, TransportRequest
from app.services.approvals import hash_action, record_decision

RADIUS_STEPS = (5, 10, 20)
TRIP_FLOW = {"assigned": "on_the_way", "on_the_way": "picked_up", "picked_up": "delivered"}
OPEN_STATUSES = ("awaiting_approval", "searching", "assigned", "on_the_way", "picked_up")
EARTH_KM = 6371.0088


class Candidate(NamedTuple):
    user: User
    profile: DriverProfile
    distance_km: float


def now() -> datetime:
    return datetime.now(UTC)


def coarse(value: float) -> float:
    """About a kilometre. Enough to find nearby drivers, too little to find a house."""
    return round(value, 2)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(a))


def steps_for(max_km: int) -> list[int]:
    steps = [s for s in RADIUS_STEPS if s <= max_km]
    return steps or [max(1, max_km)]


def find_drivers(
    db: Session, lat: float, lon: float, radius_km: float, *, skip: set[uuid.UUID] | None = None
) -> list[Candidate]:
    """Verified, available drivers inside the radius, nearest first. A box in the database
    narrows the rows; the exact distance is worked out for what is left."""
    dlat = radius_km / 111.0
    dlon = radius_km / (111.0 * max(math.cos(math.radians(lat)), 0.01))
    rows = db.execute(
        select(User, DriverProfile)
        .join(DriverProfile, DriverProfile.user_id == User.user_id)
        .join(UserRole, UserRole.user_id == User.user_id)
        .where(
            UserRole.role == "driver",
            UserRole.status == "active",
            DriverProfile.is_available.is_(True),
            DriverProfile.latitude.between(lat - dlat, lat + dlat),
            DriverProfile.longitude.between(lon - dlon, lon + dlon),
        )
    ).all()
    found: dict[uuid.UUID, Candidate] = {}
    for user, profile in rows:
        if skip and user.user_id in skip:
            continue
        if profile.latitude is None or profile.longitude is None:
            continue
        km = haversine_km(lat, lon, profile.latitude, profile.longitude)
        if km <= radius_km:
            found[user.user_id] = Candidate(user, profile, round(km, 1))
    return sorted(found.values(), key=lambda c: (c.distance_km, str(c.user.user_id)))


def action_hash(req: TransportRequest) -> str:
    """What the owner approves: exactly this pickup place, phone and animal count."""
    return hash_action(
        {
            "request": str(req.request_id),
            "animals": req.animal_count,
            "place": req.pickup_label,
            "lat": req.pickup_lat,
            "lon": req.pickup_lon,
            "phone": req.contact_phone,
        }
    )


def _offer_to(db: Session, req: TransportRequest, radius_km: int) -> int:
    asked = set(db.scalars(select(TransportOffer.driver_id).where(
        TransportOffer.request_id == req.request_id)).all())
    created = 0
    for c in find_drivers(db, req.pickup_lat, req.pickup_lon, radius_km, skip=asked):
        db.add(TransportOffer(request_id=req.request_id, driver_id=c.user.user_id,
                              distance_km=c.distance_km))
        created += 1
    return created


def decide(
    db: Session, req: TransportRequest, owner: User, approve: bool, max_km: int
) -> Approval:
    """The owner's yes or no. Only a yes starts the search, at the smallest distance."""
    approval = record_decision(
        db, subject_type="transport_request", subject_id=str(req.request_id),
        action_id="share_with_drivers", action_hash=action_hash(req), approved=approve,
        approver_label="", reason=None, verified_user=owner,
    )
    req.version += 1
    req.updated_at = now()
    if approve:
        req.status = "searching"
        req.radius_km = steps_for(max_km)[0]
        _offer_to(db, req, req.radius_km)
    else:
        req.status = "cancelled"
    return approval


def widen(db: Session, req: TransportRequest, max_km: int) -> int | None:
    """Ask drivers further away, one step at a time. None when already at the limit."""
    bigger = [s for s in steps_for(max_km) if s > req.radius_km]
    if not bigger:
        return None
    req.radius_km = bigger[0]
    req.version += 1
    req.updated_at = now()
    _offer_to(db, req, req.radius_km)
    return req.radius_km


def accept(db: Session, offer: TransportOffer) -> bool:
    """First to accept wins. The update only succeeds if the request is still searching and
    still at the version this driver read, so two at once cannot both win."""
    req = db.get(TransportRequest, offer.request_id)
    if req is None or req.status != "searching" or offer.status != "offered":
        return False
    result = db.execute(
        update(TransportRequest)
        .where(
            TransportRequest.request_id == req.request_id,
            TransportRequest.status == "searching",
            TransportRequest.version == req.version,
        )
        .values(
            status="assigned",
            assigned_driver_id=offer.driver_id,
            version=req.version + 1,
            updated_at=now(),
        )
    )
    if cast(CursorResult[Any], result).rowcount != 1:
        return False
    offer.status = "accepted"
    offer.responded_at = now()
    for other in db.scalars(select(TransportOffer).where(
            TransportOffer.request_id == req.request_id, TransportOffer.offer_id != offer.offer_id,
            TransportOffer.status == "offered")):
        other.status = "withdrawn"
        other.responded_at = now()
    return True


def advance(db: Session, req: TransportRequest, to: str) -> bool:
    if TRIP_FLOW.get(req.status) != to:
        return False
    req.status = to
    req.version += 1
    req.updated_at = now()
    return True


def cancel(db: Session, req: TransportRequest) -> bool:
    if req.status not in ("awaiting_approval", "searching", "assigned"):
        return False
    req.status = "cancelled"
    req.version += 1
    req.updated_at = now()
    for offer in db.scalars(select(TransportOffer).where(
            TransportOffer.request_id == req.request_id,
            TransportOffer.status.in_(("offered", "accepted")))):
        offer.status = "withdrawn"
        offer.responded_at = now()
    return True
