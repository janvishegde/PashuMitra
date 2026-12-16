"""Everything, for the people who run the app: see every list, and manage accounts.

The admin role cannot be asked for, approved in the app or listed in a setting: only someone
with access to the server can give it (``python -m app.services.grant_admin``). Passwords,
sign-in tokens and codes are never returned, and every read is logged. Nobody can act here on
their own account or on another admin, and nothing is deleted.
"""

import logging
import secrets
import uuid
from collections import Counter
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.core.passwords import hash_password
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import AuthSession, HouseholdMember, User
from app.models.case import Case
from app.models.claim import Claim
from app.models.household import Household
from app.models.role import RoleAudit, UserRole
from app.models.supplier import SupplierOffer
from app.models.transport import TransportRequest
from app.services import roles as roles_service

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
log = logging.getLogger("pashumitra.admin")

LIMIT = 500


class Section(BaseModel):
    key: str
    total: int
    columns: list[str]
    rows: list[list[str]]
    # One per row, only where an admin can act on the row.
    ids: list[str] = []


class Overview(BaseModel):
    sections: list[Section]


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def _section(
    db: Session, key: str, model: Any, columns: list[str], rows: list[list[Any]],
    ids: list[Any] | None = None,
) -> Section:
    total = db.scalar(select(func.count()).select_from(model)) or 0
    return Section(
        key=key, total=total, columns=columns, rows=[[_text(v) for v in r] for r in rows],
        ids=[str(i) for i in ids or []],
    )


def _newest(db: Session, model: Any, order: Any) -> list[Any]:
    return list(db.scalars(select(model).order_by(order.desc()).limit(LIMIT)))


@router.get("/overview", response_model=Overview)
def overview(user: User = Depends(require_user), db: Session = Depends(get_db)) -> Overview:
    log.info("admin overview read by %s", user.user_id)
    users = _newest(db, User, User.created_at)
    names = {u.user_id: u.display_name or u.username or u.phone for u in users}
    roles: dict[Any, list[str]] = {}
    for r in db.scalars(select(UserRole).where(UserRole.status == "active")):
        roles.setdefault(r.user_id, []).append(r.role)
    owners = {
        m.household_id: m.user_id
        for m in db.scalars(select(HouseholdMember).where(HouseholdMember.role == "owner"))
    }
    herd = Counter(db.scalars(select(Animal.household_id).where(Animal.deleted_at.is_(None))))
    animals = list(db.scalars(
        select(Animal).where(Animal.deleted_at.is_(None))
        .order_by(Animal.created_at.desc()).limit(LIMIT)))
    called = {a.animal_id: a.name_or_label or a.gov_tag_id for a in animals}

    shops = _newest(db, SupplierOffer, SupplierOffer.created_at)

    return Overview(sections=[
        _section(db, "users", User,
                 ["name", "username", "phone", "roles", "village", "joined"],
                 [[u.display_name, u.username, u.phone,
                   ", ".join(sorted(roles.get(u.user_id, []))), u.village,
                   u.created_at.date()] for u in users], [u.user_id for u in users]),
        _section(db, "households", Household, ["owner", "animals", "since"],
                 [[names.get(owners.get(h.household_id)), herd[h.household_id],
                   h.created_at.date()] for h in _newest(db, Household, Household.created_at)]),
        _section(db, "animals", Animal, ["name", "species", "breed", "tag", "owner"],
                 [[a.name_or_label, a.species, a.breed, a.gov_tag_id,
                   names.get(owners.get(a.household_id))] for a in animals]),
        _section(db, "cases", Case, ["animal", "seen", "status", "date"],
                 [[called.get(c.animal_id), c.farmer_observations, c.status, c.created_at.date()]
                  for c in _newest(db, Case, Case.created_at)]),
        _section(db, "trips", TransportRequest,
                 ["pickup", "animals", "status", "driver", "phone", "date"],
                 [[t.pickup_label, t.animal_count, t.status, names.get(t.assigned_driver_id),
                   t.contact_phone, t.created_at.date()]
                  for t in _newest(db, TransportRequest, TransportRequest.created_at)]),
        _section(db, "claims", Claim, ["reference", "animal", "status", "date"],
                 [[c.simulated_reference, called.get(c.animal_id), c.status, c.created_at.date()]
                  for c in _newest(db, Claim, Claim.created_at)]),
        _section(db, "shops", SupplierOffer, ["business", "kind", "area", "phone", "status"],
                 [[o.business_name, o.kind, o.area, o.phone, o.status]
                  for o in shops], [o.offer_id for o in shops]),
        _section(db, "roleHistory", RoleAudit, ["who", "role", "action", "by", "date"],
                 [[names.get(a.target_user_id), a.role, a.action,
                   names.get(a.actor_user_id) or a.source, a.at.date()]
                  for a in _newest(db, RoleAudit, RoleAudit.at)]),
    ])


class RoleRow(BaseModel):
    role_id: uuid.UUID
    role: str
    status: str


class Account(BaseModel):
    name: str
    protected: bool
    sessions: int
    roles: list[RoleRow]


class NewPassword(BaseModel):
    password: str


class Done(BaseModel):
    done: bool = True


def _is_admin(db: Session, user_id: uuid.UUID) -> bool:
    return db.scalars(select(UserRole.role_id).where(
        UserRole.user_id == user_id, UserRole.role == "admin")).first() is not None


def _target(db: Session, admin: User, user_id: uuid.UUID) -> User:
    """The account an action is about. Admins are changed only from the server."""
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(404, "No such account.")
    if target.user_id == admin.user_id or _is_admin(db, target.user_id):
        raise HTTPException(403, "Administrators are changed only from the server.")
    return target


def _record(db: Session, admin: User, target: uuid.UUID, action: str) -> None:
    log.info("admin %s: %s for %s", admin.user_id, action, target)
    db.add(RoleAudit(actor_user_id=admin.user_id, target_user_id=target, role="account",
                     action=action, source="admin"))


@router.get("/users/{user_id}", response_model=Account)
def account(
    user_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> Account:
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(404, "No such account.")
    rows = db.scalars(select(UserRole).where(UserRole.user_id == user_id).order_by(UserRole.role))
    sessions = db.scalar(select(func.count()).select_from(AuthSession).where(
        AuthSession.user_id == user_id)) or 0
    return Account(
        name=target.display_name or target.username or target.phone,
        protected=target.user_id == user.user_id or _is_admin(db, user_id),
        sessions=sessions,
        roles=[RoleRow(role_id=r.role_id, role=r.role, status=r.status) for r in rows],
    )


@router.post("/users/{user_id}/password", response_model=NewPassword)
def reset_password(
    user_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> NewPassword:
    """A random password, returned once and never stored as written. Signs the person out."""
    target = _target(db, user, user_id)
    if target.username is None:
        raise HTTPException(409, "This account has no username to sign in with.")
    password = secrets.token_urlsafe(9)
    target.password_hash = hash_password(password)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
    _record(db, user, user_id, "password-reset")
    db.commit()
    return NewPassword(password=password)


@router.post("/users/{user_id}/sign-out", response_model=Done)
def sign_out(
    user_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> Done:
    _target(db, user, user_id)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
    _record(db, user, user_id, "signed-out")
    db.commit()
    return Done()


def _role(db: Session, admin: User, role_id: uuid.UUID) -> UserRole:
    row = db.get(UserRole, role_id)
    if row is None:
        raise HTTPException(404, "No such role.")
    _target(db, admin, row.user_id)
    return row


@router.post("/roles/{role_id}/suspend", response_model=Done)
def suspend(
    role_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> Done:
    row = _role(db, user, role_id)
    if row.status != roles_service.ACTIVE:
        raise HTTPException(409, "Only an active role can be suspended.")
    roles_service.suspend_role(db, role_id, actor=user, note="by an administrator")
    return Done()


@router.post("/roles/{role_id}/restore", response_model=Done)
def restore(
    role_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> Done:
    row = _role(db, user, role_id)
    if row.status != roles_service.SUSPENDED:
        raise HTTPException(409, "Only a suspended role can be restored.")
    target = db.get_one(User, row.user_id)
    roles_service.grant_role(db, target, row.role, actor=user, source="admin",
                             scope_id=row.scope_id, scope_type=row.scope_type)
    return Done()


@router.post("/shops/{offer_id}/hide", response_model=Done)
def hide_shop(
    offer_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> Done:
    offer = db.get(SupplierOffer, offer_id)
    if offer is None:
        raise HTTPException(404, "No such listing.")
    offer.status = "withdrawn"
    _record(db, user, offer.supplier_user_id or user.user_id, "shop-hidden")
    db.commit()
    return Done()
