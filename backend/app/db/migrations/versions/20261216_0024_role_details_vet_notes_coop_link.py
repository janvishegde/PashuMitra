"""Role details and consent, vet notes, vets linked to users, households linked to a cooperative.

Revision ID: 20261216_0024
Revises: 20261215_0023
Create Date: 2026-12-16 09:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261216_0024"
down_revision: str | Sequence[str] | None = "20261215_0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("user_roles", sa.Column("details", sa.JSON(), nullable=True))
    op.add_column("user_roles", sa.Column("consented_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("user_roles", sa.Column("notice_version", sa.String(length=16), nullable=True))
    op.add_column(
        "households",
        sa.Column(
            "cooperative_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("cooperatives.cooperative_id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_households_cooperative_id", "households", ["cooperative_id"])
    op.add_column(
        "vets",
        sa.Column(
            "user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_vets_user_id", "vets", ["user_id"], unique=True)
    op.create_table(
        "vet_notes",
        sa.Column("note_id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "case_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("cases.case_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("vet_user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("text", sa.String(length=1000), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_vet_notes_case_id", "vet_notes", ["case_id"])


def downgrade() -> None:
    op.drop_table("vet_notes")
    op.drop_index("ix_vets_user_id", table_name="vets")
    op.drop_column("vets", "user_id")
    op.drop_index("ix_households_cooperative_id", table_name="households")
    op.drop_column("households", "cooperative_id")
    op.drop_column("user_roles", "notice_version")
    op.drop_column("user_roles", "consented_at")
    op.drop_column("user_roles", "details")
