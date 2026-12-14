import uuid
from datetime import UTC, date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(UTC)


class Animal(Base):
    """Provisional livestock animal record (Person B ID fields kept adaptable)."""

    __tablename__ = "animals"

    animal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    household_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("households.household_id", name="fk_animals_household_id_households"),
        nullable=False,
        index=True,
    )
    species: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    name_or_label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    gov_tag_id: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
        index=True,
    )
    breed: Mapped[str | None] = mapped_column(String(80), nullable=True)
    sex: Mapped[str | None] = mapped_column(String(10), nullable=True)  # female | male
    # Usually worked out from the age a farmer gives, so treat it as approximate.
    birth_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Soft delete: the row and its history stay; the animal disappears from lists everywhere.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        index=True,
    )
    # Optimistic-concurrency counter (ADR-015). Starts at 1 and rises by 1 on every accepted
    # update. A client must send the version it last saw (base_version) to change a record.
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
