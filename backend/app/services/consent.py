import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.consent import CONSENT_PURPOSES, Consent


def has_consent(db: Session, household_id: uuid.UUID, purpose: str) -> bool:
    """True only when a household explicitly granted this purpose. Default is NO."""
    row = db.scalars(
        select(Consent).where(Consent.household_id == household_id, Consent.purpose == purpose)
    ).first()
    return bool(row and row.granted)


def set_consent(
    db: Session, household_id: uuid.UUID, purpose: str, granted: bool, user_id: uuid.UUID | None
) -> Consent:
    if purpose not in CONSENT_PURPOSES:
        raise ValueError("UNKNOWN_PURPOSE")
    row = db.scalars(
        select(Consent).where(Consent.household_id == household_id, Consent.purpose == purpose)
    ).first()
    if row is None:
        row = Consent(household_id=household_id, purpose=purpose)
        db.add(row)
    row.granted = granted
    row.decided_by = user_id
    row.decided_at = datetime.now(UTC)
    db.commit()
    return row


def list_consents(db: Session, household_id: uuid.UUID) -> dict[str, bool]:
    result = dict.fromkeys(CONSENT_PURPOSES, False)
    for row in db.scalars(select(Consent).where(Consent.household_id == household_id)):
        result[row.purpose] = row.granted
    return result
