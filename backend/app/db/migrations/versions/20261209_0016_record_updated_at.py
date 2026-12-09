"""Add updated_at to vaccination and breeding records, for incremental pulls.

Existing rows get the current time, so the first incremental pull after this upgrade
re-sends them once. That is harmless: the phone only applies rows with a newer version.

Revision ID: 20261209_0016
Revises: 20261209_0015
Create Date: 2026-12-09 23:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0016"
down_revision: str | Sequence[str] | None = "20261209_0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("vaccination_records", "breeding_records")


def upgrade() -> None:
    for t in TABLES:
        op.add_column(
            t,
            sa.Column(
                "updated_at", sa.DateTime(timezone=True), nullable=False,
                server_default=sa.func.now(),
            ),
        )
        op.create_index(f"ix_{t}_updated_at", t, ["updated_at"])
    for t in ("animals", "cases"):
        op.create_index(f"ix_{t}_updated_at", t, ["updated_at"])


def downgrade() -> None:
    for t in ("cases", "animals"):
        op.drop_index(f"ix_{t}_updated_at", table_name=t)
    for t in reversed(TABLES):
        op.drop_index(f"ix_{t}_updated_at", table_name=t)
        op.drop_column(t, "updated_at")
