"""Approval records and tamper-evident action hashes (BL-8.1, 8.3)."""

import hashlib
import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.approval import Approval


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
) -> Approval:
    approval = Approval(
        subject_type=subject_type,
        subject_id=subject_id,
        action_id=action_id,
        action_hash=action_hash,
        approved=approved,
        approver_label=approver_label.strip(),
        approver_verified=False,  # no authentication yet (Phase 11)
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
