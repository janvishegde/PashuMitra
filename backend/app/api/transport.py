import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.auth import User
from app.models.transport import DriverProfile, TransportOffer, TransportRequest
from app.services import auth as auth_service
from app.services import transport as svc
from app.services.approvals import require_household_owner

router = APIRouter(prefix="/api/v1", tags=["transport"])

NOTHING_NEARBY = "Nobody nearby has said yes yet."


class RequestIn(BaseModel):
    animal_count: int = Field(ge=1, le=20)
    pickup_label: str = Field(min_length=1, max_length=120)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    contact_phone: str | None = Field(default=None, min_length=10, max_length=20)
    note: str | None = Field(default=None, max_length=200)
    urgent: bool = False
    # The owner may approve sharing in the same step. Anyone else waits for the owner.
    approve_now: bool = False


class DriverOut(BaseModel):
    name: str | None
    phone: str


class RequestOut(BaseModel):
    request_id: uuid.UUID
    household_id: uuid.UUID
    animal_count: int
    pickup_label: str
    note: str | None
    urgent: bool
    status: str
    radius_km: int
    max_radius_km: int
    version: int
    offers_sent: int
    driver: DriverOut | None
    created_at: datetime
    updated_at: datetime


class DecisionIn(BaseModel):
    approve: bool


class CallItem(BaseModel):
    name: str | None
    phone: str
    distance_km: float


class ProfileIn(BaseModel):
    is_available: bool | None = None
    share_on_call_list: bool | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    location_consent: bool = False
    clear_location: bool = False


class ProfileOut(BaseModel):
    is_available: bool
    share_on_call_list: bool
    has_location: bool
    latitude: float | None
    longitude: float | None


class OfferOut(BaseModel):
    offer_id: uuid.UUID
    request_id: uuid.UUID
    status: str
    distance_km: float
    animal_count: int
    urgent: bool
    simulated: bool
    trip_status: str
    # Only for the driver who won:
    pickup_label: str | None = None
    pickup_latitude: float | None = None
    pickup_longitude: float | None = None
    contact_phone: str | None = None
    note: str | None = None


class TripIn(BaseModel):
    status: Literal["on_the_way", "picked_up", "delivered"]


def _household_of(db: Session, request_id: uuid.UUID) -> TransportRequest:
    req = db.get(TransportRequest, request_id)
    if req is None:
        raise HTTPException(404, "No such transport request.")
    return req


def _member(db: Session, user: User, household_id: uuid.UUID) -> str:
    role = auth_service.role_in_household(db, user, household_id)
    if role is None:
        raise HTTPException(403, "This household is not yours.")
    return role


def _out(db: Session, req: TransportRequest, settings: Settings) -> RequestOut:
    sent = db.scalars(select(TransportOffer.offer_id).where(
        TransportOffer.request_id == req.request_id)).all()
    driver = None
    if req.assigned_driver_id and req.status != "cancelled":
        d = db.get(User, req.assigned_driver_id)
        if d is not None:
            driver = DriverOut(name=d.display_name, phone=d.phone)
    return RequestOut(
        request_id=req.request_id, household_id=req.household_id,
        animal_count=req.animal_count, pickup_label=req.pickup_label, note=req.note,
        urgent=req.urgent, status=req.status, radius_km=req.radius_km,
        max_radius_km=svc.steps_for(settings.transport_max_radius_km)[-1], version=req.version,
        offers_sent=len(sent), driver=driver, created_at=req.created_at,
        updated_at=req.updated_at,
    )


@router.post("/households/{household_id}/transport-requests", response_model=RequestOut,
             status_code=201)
def create_request(
    household_id: uuid.UUID,
    body: RequestIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RequestOut:
    """Ask for a vehicle. Nothing is shared with any driver until the owner says yes."""
    role = _member(db, user, household_id)
    req = TransportRequest(
        household_id=household_id, requested_by=user.user_id, animal_count=body.animal_count,
        note=body.note, urgent=body.urgent, pickup_label=body.pickup_label.strip(),
        pickup_lat=body.latitude, pickup_lon=body.longitude,
        contact_phone=body.contact_phone or user.phone,
    )
    db.add(req)
    db.flush()
    if body.approve_now:
        if role != "owner":
            raise HTTPException(403, "Only the household owner can approve sharing.")
        svc.decide(db, req, user, True, settings.transport_max_radius_km)
    db.commit()
    return _out(db, req, settings)


@router.get("/households/{household_id}/transport-requests", response_model=list[RequestOut])
def list_requests(
    household_id: uuid.UUID,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[RequestOut]:
    _member(db, user, household_id)
    rows = db.scalars(select(TransportRequest).where(
        TransportRequest.household_id == household_id
    ).order_by(TransportRequest.created_at.desc()).limit(50)).all()
    return [_out(db, r, settings) for r in rows]


@router.get("/transport-requests/{request_id}", response_model=RequestOut)
def get_request(
    request_id: uuid.UUID,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RequestOut:
    req = _household_of(db, request_id)
    _member(db, user, req.household_id)
    return _out(db, req, settings)


@router.post("/transport-requests/{request_id}/decision", response_model=RequestOut)
def decide_request(
    request_id: uuid.UUID,
    body: DecisionIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RequestOut:
    """The owner approves or refuses sharing the pickup place and phone with nearby drivers."""
    req = _household_of(db, request_id)
    try:
        require_household_owner(db, user, req.household_id)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    if req.status != "awaiting_approval":
        raise HTTPException(409, "This request was already decided.")
    svc.decide(db, req, user, body.approve, settings.transport_max_radius_km)
    db.commit()
    return _out(db, req, settings)


@router.post("/transport-requests/{request_id}/widen", response_model=RequestOut)
def widen_request(
    request_id: uuid.UUID,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RequestOut:
    req = _household_of(db, request_id)
    _member(db, user, req.household_id)
    if req.status != "searching":
        raise HTTPException(409, "Only a request that is still searching can reach further.")
    if svc.widen(db, req, settings.transport_max_radius_km) is None:
        raise HTTPException(409, "Already asking as far as allowed. Use the call list.")
    db.commit()
    return _out(db, req, settings)


@router.get("/transport-requests/{request_id}/call-list", response_model=list[CallItem])
def call_list(
    request_id: uuid.UUID,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[CallItem]:
    """Drivers who chose to be listed, within the allowed distance, for when nobody accepts.
    Available only once the owner has approved sharing."""
    req = _household_of(db, request_id)
    _member(db, user, req.household_id)
    if req.status not in ("searching", "assigned"):
        raise HTTPException(409, "The call list opens after the owner approves.")
    found = svc.find_drivers(
        db, req.pickup_lat, req.pickup_lon, svc.steps_for(settings.transport_max_radius_km)[-1]
    )
    return [
        CallItem(name=c.user.display_name, phone=c.user.phone, distance_km=c.distance_km)
        for c in found if c.profile.share_on_call_list
    ]


@router.post("/transport-requests/{request_id}/cancel", response_model=RequestOut)
def cancel_request(
    request_id: uuid.UUID,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> RequestOut:
    req = _household_of(db, request_id)
    _member(db, user, req.household_id)
    if not svc.cancel(db, req):
        raise HTTPException(409, "This trip can no longer be cancelled.")
    db.commit()
    return _out(db, req, settings)


def _profile_out(p: DriverProfile) -> ProfileOut:
    return ProfileOut(
        is_available=p.is_available, share_on_call_list=p.share_on_call_list,
        has_location=p.latitude is not None, latitude=p.latitude, longitude=p.longitude,
    )


def _my_profile(db: Session, user: User) -> DriverProfile:
    p = db.scalars(select(DriverProfile).where(DriverProfile.user_id == user.user_id)).first()
    if p is None:
        p = DriverProfile(user_id=user.user_id)
        db.add(p)
        db.flush()
    return p


@router.get("/driver/profile", response_model=ProfileOut)
def get_profile(user: User = Depends(require_user), db: Session = Depends(get_db)) -> ProfileOut:
    p = _my_profile(db, user)
    db.commit()
    return _profile_out(p)


@router.put("/driver/profile", response_model=ProfileOut)
def put_profile(
    body: ProfileIn, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> ProfileOut:
    """Availability, call-list choice and a coarse home base. A place is stored only when the
    driver ticks the consent, and it is rounded to about a kilometre."""
    p = _my_profile(db, user)
    if body.clear_location:
        p.latitude = p.longitude = p.location_consented_at = None
        p.is_available = False
    elif body.latitude is not None or body.longitude is not None:
        if body.latitude is None or body.longitude is None:
            raise HTTPException(400, "Send both latitude and longitude.")
        if not body.location_consent:
            raise HTTPException(400, "Your place is stored only with your consent.")
        p.latitude, p.longitude = svc.coarse(body.latitude), svc.coarse(body.longitude)
        p.location_consented_at = svc.now()
    if body.is_available is not None:
        if body.is_available and p.latitude is None:
            raise HTTPException(400, "Share a place first, so nearby requests can find you.")
        p.is_available = body.is_available
    if body.share_on_call_list is not None:
        p.share_on_call_list = body.share_on_call_list
    p.updated_at = svc.now()
    db.commit()
    return _profile_out(p)


def _offer_out(db: Session, offer: TransportOffer) -> OfferOut:
    req = db.get(TransportRequest, offer.request_id)
    assert req is not None
    out = OfferOut(
        offer_id=offer.offer_id, request_id=offer.request_id, status=offer.status,
        distance_km=offer.distance_km, animal_count=req.animal_count, urgent=req.urgent,
        simulated=offer.is_simulated, trip_status=req.status,
    )
    if offer.status == "accepted" and req.status != "cancelled":
        out.pickup_label = req.pickup_label
        out.pickup_latitude = req.pickup_lat
        out.pickup_longitude = req.pickup_lon
        out.contact_phone = req.contact_phone
        out.note = req.note
    return out


@router.get("/driver/offers", response_model=list[OfferOut])
def my_offers(user: User = Depends(require_user), db: Session = Depends(get_db)) -> list[OfferOut]:
    rows = db.scalars(select(TransportOffer).where(
        TransportOffer.driver_id == user.user_id
    ).order_by(TransportOffer.created_at.desc()).limit(50)).all()
    return [_offer_out(db, o) for o in rows]


def _my_offer(db: Session, user: User, offer_id: uuid.UUID) -> TransportOffer:
    offer = db.get(TransportOffer, offer_id)
    if offer is None or offer.driver_id != user.user_id:
        raise HTTPException(404, "No such offer.")
    return offer


@router.post("/driver/offers/{offer_id}/accept", response_model=OfferOut)
def accept_offer(
    offer_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> OfferOut:
    offer = _my_offer(db, user, offer_id)
    if not svc.accept(db, offer):
        db.commit()
        raise HTTPException(409, "Someone else already said yes, or the request is closed.")
    db.commit()
    return _offer_out(db, offer)


@router.post("/driver/offers/{offer_id}/decline", response_model=OfferOut)
def decline_offer(
    offer_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> OfferOut:
    offer = _my_offer(db, user, offer_id)
    if offer.status != "offered":
        raise HTTPException(409, "This offer is no longer open.")
    offer.status = "declined"
    offer.responded_at = svc.now()
    db.commit()
    return _offer_out(db, offer)


@router.post("/driver/trips/{request_id}/status", response_model=OfferOut)
def trip_status(
    request_id: uuid.UUID,
    body: TripIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> OfferOut:
    req = _household_of(db, request_id)
    if req.assigned_driver_id != user.user_id:
        raise HTTPException(403, "This trip is not yours.")
    if not svc.advance(db, req, body.status):
        raise HTTPException(409, "That step does not follow the trip's current step.")
    db.commit()
    offer = db.scalars(select(TransportOffer).where(
        TransportOffer.request_id == request_id, TransportOffer.driver_id == user.user_id
    )).one()
    return _offer_out(db, offer)
