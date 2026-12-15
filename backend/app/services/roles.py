"""Platform roles: who holds one, how they get it, and the history of every change.

Household roles (owner, member, paravet) are not handled here; see ``services.auth``.

Until now three roles were phone numbers in settings. They still work: a listed phone holds
the role, and signing in writes the matching row so the history is in the database. A row can
be suspended to withdraw a listed phone's access without editing settings.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.permissions import GRANTED_ONLY_ROLES, PLATFORM_ROLES
from app.models.auth import User
from app.models.role import RoleAudit, UserRole

# The settings that used to be the whole role system: role -> setting holding the phones.
LEGACY_ALLOWLISTS = {
    "operator": "operator_phones",
    "knowledge_admin": "knowledge_admin_phones",
    "cooperative_staff": "coop_admin_phones",
}

# What each role is called when nobody holds it or the caller may not use it.
ROLE_LABELS = {
    "operator": ("No operators are configured.", "Only an operator can do this."),
    "knowledge_admin": (
        "No knowledge administrators are configured.",
        "Only a knowledge administrator can do this.",
    ),
    "cooperative_staff": ("No cooperative viewers are configured.", "Cooperative access only."),
}

PENDING, ACTIVE, REJECTED, SUSPENDED = "pending", "active", "rejected", "suspended"


class AccessDenied(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class RoleError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _scope_key(scope_id: uuid.UUID | None) -> str:
    return str(scope_id) if scope_id else ""


def _legacy_phones(settings: Settings, role: str) -> set[str]:
    name = LEGACY_ALLOWLISTS.get(role)
    raw = getattr(settings, name, "") if name else ""
    return {p.strip() for p in raw.split(",") if p.strip()}


def _audit(
    db: Session,
    *,
    action: str,
    role: str,
    target: uuid.UUID,
    actor: uuid.UUID | None,
    source: str,
    detail: str | None = None,
) -> None:
    db.add(
        RoleAudit(
            action=action,
            role=role,
            target_user_id=target,
            actor_user_id=actor,
            source=source,
            detail=detail[:300] if detail else None,
        )
    )


def _row(db: Session, user_id: uuid.UUID, role: str, scope_id: uuid.UUID | None) -> UserRole | None:
    return db.scalars(
        select(UserRole).where(
            UserRole.user_id == user_id,
            UserRole.role == role,
            UserRole.scope_key == _scope_key(scope_id),
        )
    ).first()


def _check_role(role: str) -> None:
    if role not in PLATFORM_ROLES:
        raise RoleError("BAD_ROLE", f"'{role}' is not a platform role.")


def request_role(
    db: Session,
    user: User,
    role: str,
    *,
    scope_id: uuid.UUID | None = None,
    scope_type: str | None = None,
    note: str | None = None,
    details: dict[str, str] | None = None,
    notice_version: str | None = None,
) -> UserRole:
    """Someone asks for a role. It stays pending, with no access, until an operator decides.
    Asking again is harmless; asking again after a rejection reopens the request. The
    details are what the person told us and the notice they accepted when they did."""
    _check_role(role)
    if role in GRANTED_ONLY_ROLES:
        raise RoleError("NOT_REQUESTABLE", "This role is given by an administrator only.")
    row = _row(db, user.user_id, role, scope_id)
    if row is not None:
        if row.status == REJECTED:
            row.status = PENDING
            row.note = note
            row.details = details
            row.notice_version = notice_version
            row.consented_at = datetime.now(UTC) if notice_version else None
            _audit(db, action="requested", role=role, target=user.user_id,
                   actor=user.user_id, source="self-service", detail="asked again")
            db.commit()
        return row
    row = UserRole(
        user_id=user.user_id, role=role, status=PENDING, scope_id=scope_id,
        scope_type=scope_type, scope_key=_scope_key(scope_id), source="self-service", note=note,
        details=details, notice_version=notice_version,
        consented_at=datetime.now(UTC) if notice_version else None,
    )
    db.add(row)
    _audit(db, action="requested", role=role, target=user.user_id,
           actor=user.user_id, source="self-service")
    db.commit()
    return row


def grant_role(
    db: Session,
    user: User,
    role: str,
    *,
    actor: User | None,
    source: str,
    scope_id: uuid.UUID | None = None,
    scope_type: str | None = None,
    note: str | None = None,
) -> UserRole:
    """Give a role straight away (an operator, or the allow-list at sign-in). Idempotent."""
    _check_role(role)
    row = _row(db, user.user_id, role, scope_id)
    actor_id = actor.user_id if actor else None
    if row is None:
        row = UserRole(
            user_id=user.user_id, role=role, status=ACTIVE, scope_id=scope_id,
            scope_type=scope_type, scope_key=_scope_key(scope_id), source=source,
            decided_by=actor_id, note=note,
        )
        db.add(row)
        _audit(db, action="granted", role=role, target=user.user_id, actor=actor_id,
               source=source, detail=note)
    elif row.status != ACTIVE:
        was = row.status
        row.status = ACTIVE
        row.decided_by = actor_id
        _audit(db, action="approved" if was == PENDING else "granted", role=role,
               target=user.user_id, actor=actor_id, source=source, detail=f"was {was}")
    db.commit()
    return row


def decide_role(
    db: Session,
    role_id: uuid.UUID,
    *,
    approve: bool,
    actor: User,
    note: str | None = None,
    scope_id: uuid.UUID | None = None,
    scope_type: str | None = None,
) -> UserRole:
    """An operator approves or rejects a pending request. On approval the operator may pin
    the role to a scope (for example the cooperative a staff member belongs to)."""
    row = db.get(UserRole, role_id)
    if row is None:
        raise RoleError("NOT_FOUND", "No such role request.")
    if row.status != PENDING:
        raise RoleError("NOT_PENDING", "This request has already been decided.")
    if approve and scope_id is not None:
        row.scope_id = scope_id
        row.scope_type = scope_type
        row.scope_key = _scope_key(scope_id)
    row.status = ACTIVE if approve else REJECTED
    row.decided_by = actor.user_id
    row.note = note or row.note
    _audit(db, action="approved" if approve else "rejected", role=row.role,
           target=row.user_id, actor=actor.user_id, source="operator", detail=note)
    db.commit()
    return row


def suspend_role(
    db: Session, role_id: uuid.UUID, *, actor: User, note: str | None = None
) -> UserRole:
    row = db.get(UserRole, role_id)
    if row is None:
        raise RoleError("NOT_FOUND", "No such role.")
    row.status = SUSPENDED
    row.decided_by = actor.user_id
    _audit(db, action="suspended", role=row.role, target=row.user_id,
           actor=actor.user_id, source="operator", detail=note)
    db.commit()
    return row


def revoke_role(db: Session, role_id: uuid.UUID, *, actor: User, note: str | None = None) -> None:
    row = db.get(UserRole, role_id)
    if row is None:
        raise RoleError("NOT_FOUND", "No such role.")
    _audit(db, action="revoked", role=row.role, target=row.user_id,
           actor=actor.user_id, source="operator", detail=note)
    db.delete(row)
    db.commit()


def active_roles(db: Session, user_id: uuid.UUID) -> set[str]:
    return set(
        db.scalars(
            select(UserRole.role).where(UserRole.user_id == user_id, UserRole.status == ACTIVE)
        ).all()
    )


def ensure_allowlist_roles(db: Session, user: User, settings: Settings) -> None:
    """Write a row for each role the user's phone is listed for in settings (idempotent),
    so the database shows, and can suspend, what the settings grant."""
    for role in LEGACY_ALLOWLISTS:
        listed = user.phone in _legacy_phones(settings, role)
        if listed and _row(db, user.user_id, role, None) is None:
            grant_role(db, user, role, actor=None, source="allow-list",
                       note=f"listed in {LEGACY_ALLOWLISTS[role].upper()}")


def role_is_configured(db: Session, settings: Settings, role: str) -> bool:
    """A role is configured once a phone is listed for it or any row exists for it, whatever
    its status, so suspending the only holder closes the role instead of reopening it."""
    if _legacy_phones(settings, role):
        return True
    found = db.scalars(select(UserRole.role_id).where(UserRole.role == role).limit(1)).first()
    return found is not None


def holds_role(db: Session, user: User, settings: Settings, role: str) -> bool:
    statuses = set(
        db.scalars(
            select(UserRole.status).where(UserRole.user_id == user.user_id, UserRole.role == role)
        ).all()
    )
    if SUSPENDED in statuses:
        return False  # a suspension beats the allow-list
    if ACTIVE in statuses:
        return True
    return user.phone in _legacy_phones(settings, role)


def authorize_platform_role(
    db: Session, user: User | None, settings: Settings, role: str, *, strict: bool = False
) -> User | None:
    """The single rule for platform-role routes.

    * Nobody holds the role yet: open in development, refused once sign-in is required.
    * ``strict`` roles (clinical ones, such as vet) are never open: the caller must hold them.
    * Otherwise the caller must be signed in and hold the role (an active row, or a phone in
      the legacy list); a suspended row refuses even a listed phone.
    """
    not_configured, not_allowed = ROLE_LABELS.get(
        role, (f"No one holds the {role} role yet.", f"Only the {role} role can do this.")
    )
    if not strict and not role_is_configured(db, settings, role):
        if settings.require_auth:
            raise AccessDenied(403, not_configured)
        return user
    if user is None:
        raise AccessDenied(401, "Please sign in.")
    if not holds_role(db, user, settings, role):
        raise AccessDenied(403, not_allowed)
    return user


def cooperative_scope(db: Session, user: User | None, settings: Settings) -> set[uuid.UUID] | None:
    """Which cooperatives a cooperative viewer may see: None means all (a person listed in
    settings, an unscoped role, or development with nobody configured); otherwise exactly the
    cooperatives their active staff roles are pinned to."""
    if user is None or user.phone in _legacy_phones(settings, "cooperative_staff"):
        return None
    rows = db.scalars(
        select(UserRole).where(
            UserRole.user_id == user.user_id,
            UserRole.role == "cooperative_staff",
            UserRole.status == ACTIVE,
        )
    ).all()
    if not rows:
        return None  # open mode: nobody is configured, so nothing to narrow to
    if any(r.scope_id is None for r in rows):
        return None
    return {r.scope_id for r in rows if r.scope_id is not None}
