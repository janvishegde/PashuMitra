import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.auth import User
from app.models.role import UserRole
from app.models.supplier import SupplierContact, SupplierOffer
from app.services import auth as auth_service
from app.services.approvals import hash_action, record_decision, require_household_owner
from app.services.transport import now

router = APIRouter(prefix="/api/v1", tags=["offers"])


class OfferOut(BaseModel):
    offer_id: uuid.UUID
    kind: str
    business_name: str
    area: str
    district: str
    phone: str
    headline: str | None
    is_demo: bool


class MyOfferOut(OfferOut):
    status: str


class OfferIn(BaseModel):
    district: str = Field(min_length=1, max_length=80)
    headline: str | None = Field(default=None, max_length=120)


class DecisionIn(BaseModel):
    approve: bool


class ContactIn(BaseModel):
    household_id: uuid.UUID
    approve_now: bool = False


class ContactOut(BaseModel):
    contact_id: uuid.UUID
    offer_id: uuid.UUID
    business_name: str
    status: str
    created_at: datetime


class SupplierContactOut(BaseModel):
    contact_id: uuid.UUID
    business_name: str
    name: str | None
    phone: str
    decided_at: datetime | None


def _offer_out(o: SupplierOffer) -> OfferOut:
    return OfferOut(
        offer_id=o.offer_id, kind=o.kind, business_name=o.business_name, area=o.area,
        district=o.district, phone=o.phone, headline=o.headline, is_demo=o.is_demo,
    )


@router.get("/offers", response_model=list[OfferOut])
def list_offers(
    kind: Literal["feed", "medicine"],
    district: str = Query(min_length=1, max_length=80),
    db: Session = Depends(get_db),
) -> list[OfferOut]:
    """Approved offers in one district. This takes no animal, case or household, so nothing
    about anyone's health or herd can change what is shown."""
    rows = db.scalars(select(SupplierOffer).where(
        SupplierOffer.status == "active", SupplierOffer.kind == kind,
        func.lower(SupplierOffer.district) == district.strip().lower(),
    ).order_by(SupplierOffer.business_name).limit(10)).all()
    return [_offer_out(o) for o in rows]


@router.get("/offers/districts", response_model=list[str])
def districts(db: Session = Depends(get_db)) -> list[str]:
    return list(db.scalars(select(SupplierOffer.district).where(
        SupplierOffer.status == "active").distinct().order_by(SupplierOffer.district)).all())


# --- the supplier's side -------------------------------------------------------------------

def _supplier_details(db: Session, user: User) -> dict[str, str]:
    row = db.scalars(select(UserRole).where(
        UserRole.user_id == user.user_id, UserRole.role == "supplier", UserRole.status == "active"
    )).first()
    return dict(row.details or {}) if row else {}


@router.post("/supplier/offers", response_model=MyOfferOut, status_code=201)
def create_offer(
    body: OfferIn, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> MyOfferOut:
    """A verified supplier proposes an offer. It is shown only after an operator approves it.
    A medicine shop is listed by name only: no products, prices or claims."""
    d = _supplier_details(db, user)
    kind = d.get("supplier_type")
    if kind not in ("feed", "medicine"):
        raise HTTPException(400, "Your supplier details are incomplete.")
    offer = SupplierOffer(
        supplier_user_id=user.user_id, kind=kind, business_name=d.get("business_name", ""),
        area=d.get("shop_area", ""), district=body.district.strip(),
        phone=d.get("phone") or user.phone,
        headline=body.headline.strip() if (body.headline and kind == "feed") else None,
    )
    db.add(offer)
    db.commit()
    return MyOfferOut(**_offer_out(offer).model_dump(), status=offer.status)


@router.get("/supplier/offers", response_model=list[MyOfferOut])
def my_offers(
    user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[MyOfferOut]:
    rows = db.scalars(select(SupplierOffer).where(
        SupplierOffer.supplier_user_id == user.user_id
    ).order_by(SupplierOffer.created_at.desc())).all()
    return [MyOfferOut(**_offer_out(o).model_dump(), status=o.status) for o in rows]


@router.post("/supplier/offers/{offer_id}/withdraw", response_model=MyOfferOut)
def withdraw(
    offer_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> MyOfferOut:
    offer = db.get(SupplierOffer, offer_id)
    if offer is None or offer.supplier_user_id != user.user_id:
        raise HTTPException(404, "No such offer.")
    offer.status = "withdrawn"
    db.commit()
    return MyOfferOut(**_offer_out(offer).model_dump(), status=offer.status)


@router.get("/supplier/contacts", response_model=list[SupplierContactOut])
def my_contacts(
    user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[SupplierContactOut]:
    """Families who asked to be contacted and whose owner approved. Nobody else appears."""
    rows = db.execute(
        select(SupplierContact, SupplierOffer, User)
        .join(SupplierOffer, SupplierOffer.offer_id == SupplierContact.offer_id)
        .join(User, User.user_id == SupplierContact.requested_by)
        .where(SupplierOffer.supplier_user_id == user.user_id,
               SupplierContact.status == "approved")
        .order_by(SupplierContact.decided_at.desc())
    ).all()
    return [
        SupplierContactOut(contact_id=c.contact_id, business_name=o.business_name,
                           name=u.display_name, phone=u.phone, decided_at=c.decided_at)
        for c, o, u in rows
    ]


# --- the operator's side -------------------------------------------------------------------

@router.get("/offers/review", response_model=list[MyOfferOut])
def review_list(db: Session = Depends(get_db)) -> list[MyOfferOut]:
    rows = db.scalars(select(SupplierOffer).where(
        SupplierOffer.status == "pending").order_by(SupplierOffer.created_at)).all()
    return [MyOfferOut(**_offer_out(o).model_dump(), status=o.status) for o in rows]


@router.post("/offers/{offer_id}/decision", response_model=MyOfferOut)
def review_decide(
    offer_id: uuid.UUID, body: DecisionIn, db: Session = Depends(get_db)
) -> MyOfferOut:
    offer = db.get(SupplierOffer, offer_id)
    if offer is None:
        raise HTTPException(404, "No such offer.")
    if offer.status != "pending":
        raise HTTPException(409, "This offer was already decided.")
    offer.status = "active" if body.approve else "rejected"
    db.commit()
    return MyOfferOut(**_offer_out(offer).model_dump(), status=offer.status)


# --- the household's side ------------------------------------------------------------------

def _contact_out(db: Session, c: SupplierContact) -> ContactOut:
    offer = db.get(SupplierOffer, c.offer_id)
    return ContactOut(contact_id=c.contact_id, offer_id=c.offer_id,
                      business_name=offer.business_name if offer else "", status=c.status,
                      created_at=c.created_at)


def _decide(db: Session, c: SupplierContact, owner: User, approve: bool) -> None:
    record_decision(
        db, subject_type="supplier_contact", subject_id=str(c.contact_id),
        action_id="share_contact_with_supplier",
        action_hash=hash_action({"contact": str(c.contact_id), "offer": str(c.offer_id),
                                 "household": str(c.household_id), "phone": owner.phone}),
        approved=approve, approver_label="", reason=None, verified_user=owner,
    )
    c.status = "approved" if approve else "refused"
    c.decided_at = now()


@router.post("/offers/{offer_id}/contact-requests", response_model=ContactOut, status_code=201)
def ask_to_be_contacted(
    offer_id: uuid.UUID,
    body: ContactIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> ContactOut:
    """Ask a supplier to get in touch. The supplier gets the requester's name and phone only
    when the household owner approves."""
    offer = db.get(SupplierOffer, offer_id)
    if offer is None or offer.status != "active":
        raise HTTPException(404, "No such offer.")
    role = auth_service.role_in_household(db, user, body.household_id)
    if role is None:
        raise HTTPException(403, "This household is not yours.")
    c = SupplierContact(offer_id=offer_id, household_id=body.household_id,
                        requested_by=user.user_id)
    db.add(c)
    db.flush()
    if body.approve_now:
        if role != "owner":
            raise HTTPException(403, "Only the household owner can approve sharing.")
        _decide(db, c, user, True)
    db.commit()
    return _contact_out(db, c)


@router.get("/households/{household_id}/supplier-contacts", response_model=list[ContactOut])
def household_contacts(
    household_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[ContactOut]:
    if auth_service.role_in_household(db, user, household_id) is None:
        raise HTTPException(403, "This household is not yours.")
    rows = db.scalars(select(SupplierContact).where(
        SupplierContact.household_id == household_id
    ).order_by(SupplierContact.created_at.desc()).limit(50)).all()
    return [_contact_out(db, c) for c in rows]


@router.post("/supplier-contacts/{contact_id}/decision", response_model=ContactOut)
def decide_contact(
    contact_id: uuid.UUID,
    body: DecisionIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> ContactOut:
    c = db.get(SupplierContact, contact_id)
    if c is None:
        raise HTTPException(404, "No such request.")
    try:
        require_household_owner(db, user, c.household_id)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    if c.status != "awaiting_approval":
        raise HTTPException(409, "This request was already decided.")
    _decide(db, c, user, body.approve)
    db.commit()
    return _contact_out(db, c)
