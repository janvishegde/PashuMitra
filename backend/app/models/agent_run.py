import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(UTC)


class AgentRun(Base):
    """Persistent state and audit history for a deterministic agent run."""

    __tablename__ = "agent_runs"
    __table_args__ = (
        # At most one non-finished run per case (BL-6.9).
        Index(
            "uq_agent_runs_one_active_per_case",
            "case_id",
            unique=True,
            postgresql_where=text("current_state NOT IN ('COMPLETED','ESCALATED','FAILED')"),
            sqlite_where=text("current_state NOT IN ('COMPLETED','ESCALATED','FAILED')"),
        ),
    )

    run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("cases.case_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("animals.animal_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    current_state: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        index=True,
    )
    objective: Mapped[str] = mapped_column(Text, nullable=False)
    planned_action: Mapped[dict[str, Any] | None] = mapped_column(
        JSON,
        nullable=True,
    )
    executed_action_ids: Mapped[list[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )
    action_history: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON,
        nullable=False,
        default=list,
    )
    # Case memory captured at UNDERSTAND, vet candidates and executor results (BL-6.4, 6.2).
    context: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    approval_required: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
    )
    approval_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="not_required",
    )
    approved_action_id: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
    )
    retry_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )
    retry_limit: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=2,
    )
    external_response_status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="none",
    )
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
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
