"""Approval records and tamper-evident action hashes (BL-8.1, 8.3)."""

import hashlib
import json
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.animal import Animal
from app.models.approval import Approval
from app.models.auth import User
from app.models.case import Case


def hash_action(subject: dict[str, Any]) -> str:
    """Stable SHA-256 of exactly what is being approved. Any change gives a new hash."""
    canonical = json.dumps(subject, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def record_decision(
    session: Session,
    *,
    subject_type: str,
    subject_id: str,
    action_id: str,
    action_hash: str,
    approved: bool,
    approver_label: str,
    reason: str | None,
    verified_user: User | None = None,
) -> Approval:
    approval = Approval(
        subject_type=subject_type,
        subject_id=subject_id,
        action_id=action_id,
        action_hash=action_hash,
        approved=approved,
        approver_label=(verified_user.display_name or verified_user.phone)
        if verified_user
        else approver_label.strip(),
        # True only for a signed-in household owner (ADR-019). A typed name is a simulation.
        approver_verified=verified_user is not None,
        approver_user_id=verified_user.user_id if verified_user else None,
        reason=reason,
    )
    session.add(approval)
    session.flush()
    return approval


def latest_decision(session: Session, subject_type: str, subject_id: str) -> Approval | None:
    return session.scalars(
        select(Approval)
        .where(Approval.subject_type == subject_type, Approval.subject_id == subject_id)
        .order_by(Approval.decided_at.desc(), Approval.approval_id)
        .limit(1)
    ).first()


def list_decisions(session: Session, subject_type: str, subject_id: str) -> list[Approval]:
    return list(
        session.scalars(
            select(Approval)
            .where(Approval.subject_type == subject_type, Approval.subject_id == subject_id)
            .order_by(Approval.decided_at, Approval.approval_id)
        )
    )


class NotHouseholdOwnerError(PermissionError):
    pass


def household_of_case(session: Session, case_id: uuid.UUID) -> uuid.UUID | None:
    return session.scalar(
        select(Animal.household_id).join(Case, Case.animal_id == Animal.animal_id).where(
            Case.case_id == case_id
        )
    )


def require_household_owner(session: Session, user: User, household_id: uuid.UUID | None) -> None:
    """Only the household's owner may approve (ADR-019). Everyone else, including members of
    the same household, is refused in the MVP; delegation is a later, explicit change."""
    from app.services.auth import role_in_household

    if household_id is None or role_in_household(session, user, household_id) != "owner":
        raise NotHouseholdOwnerError("Only the household owner can approve.")
