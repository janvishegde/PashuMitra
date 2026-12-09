"""Add animals.deleted_at (soft delete).

Revision ID: 20261210_0019
Revises: 20261209_0018
Create Date: 2026-12-10 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261210_0019"
down_revision: str | Sequence[str] | None = "20261209_0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("animals", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("animals", "deleted_at")
