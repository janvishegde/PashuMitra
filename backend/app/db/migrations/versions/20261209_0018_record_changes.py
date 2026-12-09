"""Add record_changes (edit history for animals and cases).

Revision ID: 20261209_0018
Revises: 20261209_0017
Create Date: 2026-12-10 00:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0018"
down_revision: str | Sequence[str] | None = "20261209_0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "record_changes",
        sa.Column("change_id", sa.Uuid(), primary_key=True),
        sa.Column("entity_type", sa.String(16), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column("animal_id", sa.Uuid(), nullable=False),
        sa.Column("household_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("changes", sa.JSON(), nullable=False),
        sa.Column("changed_by", sa.Uuid(), sa.ForeignKey("users.user_id", ondelete="SET NULL"),
                  nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for col in ("entity_id", "animal_id", "household_id", "created_at"):
        op.create_index(f"ix_record_changes_{col}", "record_changes", [col])


def downgrade() -> None:
    for col in ("created_at", "household_id", "animal_id", "entity_id"):
        op.drop_index(f"ix_record_changes_{col}", table_name="record_changes")
    op.drop_table("record_changes")
