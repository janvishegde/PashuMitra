"""Everything, for the people who run the app. Read only.

The admin role cannot be asked for, approved in the app or listed in a setting: only someone
with access to the server can give it (``python -m app.services.grant_admin``). Passwords,
sign-in tokens and codes are never returned, and every read is logged.
"""

import logging
from collections import Counter
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.animal import Animal
from app.models.auth import HouseholdMember, User
from app.models.case import Case
from app.models.claim import Claim
from app.models.household import Household
from app.models.role import RoleAudit, UserRole
from app.models.supplier import SupplierOffer
from app.models.transport import TransportRequest

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
log = logging.getLogger("pashumitra.admin")

LIMIT = 500


class Section(BaseModel):
    key: str
    total: int
    columns: list[str]
    rows: list[list[str]]


class Overview(BaseModel):
    sections: list[Section]


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def _section(
    db: Session, key: str, model: Any, columns: list[str], rows: list[list[Any]]
) -> Section:
    total = db.scalar(select(func.count()).select_from(model)) or 0
    return Section(
        key=key, total=total, columns=columns, rows=[[_text(v) for v in r] for r in rows]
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

    return Overview(sections=[
        _section(db, "users", User,
                 ["name", "username", "phone", "roles", "village", "joined"],
                 [[u.display_name, u.username, u.phone,
                   ", ".join(sorted(roles.get(u.user_id, []))), u.village,
                   u.created_at.date()] for u in users]),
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
                  for o in _newest(db, SupplierOffer, SupplierOffer.created_at)]),
        _section(db, "roleHistory", RoleAudit, ["who", "role", "action", "by", "date"],
                 [[names.get(a.target_user_id), a.role, a.action,
                   names.get(a.actor_user_id) or a.source, a.at.date()]
                  for a in _newest(db, RoleAudit, RoleAudit.at)]),
    ])
