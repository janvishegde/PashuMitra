import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, String, Text, Uuid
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
    )
    # Client-side timestamp of the last accepted change (last-write-wins, ADR-015).
    client_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
