"""Add consents.

Revision ID: 20261209_0013
Revises: 20261209_0012
Create Date: 2026-12-09 20:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0013"
down_revision: str | Sequence[str] | None = "20261209_0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "consents",
        sa.Column("consent_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("household_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("purpose", sa.String(32), nullable=False),
        sa.Column("granted", sa.Boolean(), nullable=False),
        sa.Column("decided_by", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("consent_id"),
        sa.ForeignKeyConstraint(["decided_by"], ["users.user_id"], ondelete="SET NULL"),
        sa.UniqueConstraint("household_id", "purpose", name="uq_consent_household_purpose"),
    )
    op.create_index("ix_consents_household_id", "consents", ["household_id"])


def downgrade() -> None:
    op.drop_index("ix_consents_household_id", table_name="consents")
    op.drop_table("consents")
