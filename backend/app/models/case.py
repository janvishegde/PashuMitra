import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(UTC)


class Case(Base):
    """Provisional livestock health case (no diagnosis or prescription fields)."""

    __tablename__ = "cases"

    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("animals.animal_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="open",
        index=True,
    )
    # Farmer-reported observations kept strictly separate from model/rule outputs
    farmer_observations: Mapped[str] = mapped_column(Text, nullable=False)
    # Adaptable provisional triage metadata from Person C (no diagnosis/prescription)
    triage_metadata: Mapped[dict[str, Any] | None] = mapped_column(
        JSON,
        nullable=True,
    )
    assigned_vet_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("vets.vet_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    family_approval_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="not_required",
        index=True,
    )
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
    # Optimistic-concurrency counter (ADR-015); see Animal.version.
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    # Coarse area (rounded to 0.1 degree, about 11 km), stored only with location_sharing
    # consent. Used for the outbreak map; never the exact farm position.
    area_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    area_lon: Mapped[float | None] = mapped_column(Float, nullable=True)
