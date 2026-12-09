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


def has_consent_if_known(db: Session, household_id: uuid.UUID, purpose: str) -> bool:
    """Like has_consent, but False when the consents table does not exist (partial schemas)."""
    from sqlalchemy import inspect

    if not inspect(db.get_bind()).has_table(Consent.__tablename__):
        return False
    return has_consent(db, household_id, purpose)


AREA_DECIMALS = 1


def coarse_area(latitude: object, longitude: object) -> tuple[float, float] | None:
    """Round a position to about 11 km. None if the values are not valid coordinates."""
    if isinstance(latitude, bool) or isinstance(longitude, bool):
        return None
    if not isinstance(latitude, int | float) or not isinstance(longitude, int | float):
        return None
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return None
    return round(float(latitude), AREA_DECIMALS), round(float(longitude), AREA_DECIMALS)


def purge_photo_backup(db: Session, household_id: uuid.UUID) -> int:
    """Delete every backed-up photo of the household. Returns how many were removed."""
    from sqlalchemy import delete, inspect

    from app.models.animal_photo import AnimalPhoto

    if not inspect(db.get_bind()).has_table(AnimalPhoto.__tablename__):
        return 0
    from sqlalchemy import func, select

    count = db.scalar(
        select(func.count())
        .select_from(AnimalPhoto)
        .where(AnimalPhoto.household_id == household_id)
    )
    db.execute(delete(AnimalPhoto).where(AnimalPhoto.household_id == household_id))
    db.commit()
    return int(count or 0)
