"""Add vaccination_records and breeding_records.

Revision ID: 20261209_0012
Revises: 20261209_0011
Create Date: 2026-12-09 19:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0012"
down_revision: str | Sequence[str] | None = "20261209_0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _common() -> list[sa.Column]:
    return [
        sa.Column("record_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("animal_id", sa.Uuid(as_uuid=True), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "vaccination_records",
        *_common(),
        sa.Column("vaccine_name", sa.String(120), nullable=False),
        sa.Column("given_on", sa.Date(), nullable=False),
        sa.Column("next_due_on", sa.Date(), nullable=True),
        sa.Column("notes", sa.String(300), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.animal_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("record_id", name=op.f("pk_vaccination_records")),
    )
    op.create_index("ix_vaccination_records_animal_id", "vaccination_records", ["animal_id"])
    op.create_table(
        "breeding_records",
        *_common(),
        sa.Column("event_type", sa.String(24), nullable=False),
        sa.Column("event_on", sa.Date(), nullable=False),
        sa.Column("notes", sa.String(300), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["animal_id"], ["animals.animal_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("record_id", name=op.f("pk_breeding_records")),
    )
    op.create_index("ix_breeding_records_animal_id", "breeding_records", ["animal_id"])


def downgrade() -> None:
    op.drop_table("breeding_records")
    op.drop_table("vaccination_records")
