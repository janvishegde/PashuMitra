"""Details asked at first sign-in: where the person lives and their consent to keep it.

Revision ID: 20261219_0027
Revises: 20261218_0026
Create Date: 2026-12-19 09:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261219_0027"
down_revision: str | Sequence[str] | None = "20261218_0026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_COLUMNS = (
    ("village", sa.String(80)),
    ("taluk", sa.String(80)),
    ("district", sa.String(80)),
    ("pin_code", sa.String(6)),
    ("language", sa.String(5)),
    ("animals_count", sa.Integer()),
    ("details_consent_at", sa.DateTime(timezone=True)),
)


def upgrade() -> None:
    for name, kind in _COLUMNS:
        op.add_column("users", sa.Column(name, kind, nullable=True))


def downgrade() -> None:
    for name, _ in reversed(_COLUMNS):
        op.drop_column("users", name)
