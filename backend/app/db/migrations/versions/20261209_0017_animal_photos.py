"""Add animal_photos for consented photo backup.

Revision ID: 20261209_0017
Revises: 20261209_0016
Create Date: 2026-12-09 23:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0017"
down_revision: str | Sequence[str] | None = "20261209_0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "animal_photos",
        sa.Column("photo_id", sa.Uuid(), primary_key=True),
        sa.Column("animal_id", sa.Uuid(), sa.ForeignKey("animals.animal_id", ondelete="CASCADE"),
                  nullable=False),
        sa.Column("household_id", sa.Uuid(), nullable=False),
        sa.Column("content_type", sa.String(32), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), sa.ForeignKey("users.user_id", ondelete="SET NULL"),
                  nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_animal_photos_animal_id", "animal_photos", ["animal_id"])
    op.create_index("ix_animal_photos_household_id", "animal_photos", ["household_id"])


def downgrade() -> None:
    op.drop_index("ix_animal_photos_household_id", table_name="animal_photos")
    op.drop_index("ix_animal_photos_animal_id", table_name="animal_photos")
    op.drop_table("animal_photos")
