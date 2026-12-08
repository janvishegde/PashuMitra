"""Add client_changed_at to animals and cases for last-write-wins sync (ADR-015).

Revision ID: 20261208_0005
Revises: 20261207_0004
Create Date: 2026-12-08 20:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261208_0005"
down_revision: str | Sequence[str] | None = "20261207_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("animals", "cases"):
        op.add_column(
            table,
            sa.Column("client_changed_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    for table in ("cases", "animals"):
        op.drop_column(table, "client_changed_at")
