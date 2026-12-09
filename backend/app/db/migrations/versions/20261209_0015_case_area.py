"""Add coarse case area (cases.area_lat, area_lon) for the outbreak map.

Revision ID: 20261209_0015
Revises: 20261209_0014
Create Date: 2026-12-09 22:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0015"
down_revision: str | Sequence[str] | None = "20261209_0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("cases", sa.Column("area_lat", sa.Float(), nullable=True))
    op.add_column("cases", sa.Column("area_lon", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("cases", "area_lon")
    op.drop_column("cases", "area_lat")
