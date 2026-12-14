"""Add health events: what the farmer noticed, with an optional date to check again.

Revision ID: 20261214_0022
Revises: 20261214_0021
Create Date: 2026-12-14 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261214_0022"
down_revision: str | Sequence[str] | None = "20261214_0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "health_events",
        sa.Column("record_id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "animal_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("animals.animal_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "case_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("cases.case_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("event_type", sa.String(length=24), nullable=False),
        sa.Column("observed_on", sa.Date(), nullable=False),
        sa.Column("notes", sa.String(length=500), nullable=True),
        sa.Column("follow_up_on", sa.Date(), nullable=True),
        sa.Column("follow_up_done_on", sa.Date(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    for column in ("animal_id", "case_id", "updated_at"):
        op.create_index(f"ix_health_events_{column}", "health_events", [column])


def downgrade() -> None:
    op.drop_table("health_events")
