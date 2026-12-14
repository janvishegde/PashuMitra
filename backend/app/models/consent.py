import uuid
from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

CONSENT_PURPOSES = (
    "location_sharing",
    "history_sharing",
    "external_submission",
    "assisted_entry",
    "photo_backup",
)


def utc_now() -> datetime:
    return datetime.now(UTC)


class Consent(Base):
    """A household's yes/no for one purpose (BL-11.4). Absence of a row means NO consent."""

    __tablename__ = "consents"
    __table_args__ = (
        UniqueConstraint("household_id", "purpose", name="uq_consent_household_purpose"),
    )

    consent_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    household_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("households.household_id", name="fk_consents_household_id_households"),
        nullable=False,
        index=True,
    )
    purpose: Mapped[str] = mapped_column(String(32), nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    decided_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    decided_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
