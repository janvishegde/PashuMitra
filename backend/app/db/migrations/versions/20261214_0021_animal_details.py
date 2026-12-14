"""Add breed, sex and birth date to animals (all optional).

Revision ID: 20261214_0021
Revises: 20261214_0020
Create Date: 2026-12-14 15:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261214_0021"
down_revision: str | Sequence[str] | None = "20261214_0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("animals", sa.Column("breed", sa.String(length=80), nullable=True))
    op.add_column("animals", sa.Column("sex", sa.String(length=10), nullable=True))
    op.add_column("animals", sa.Column("birth_date", sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("animals") as batch:
        batch.drop_column("birth_date")
        batch.drop_column("sex")
        batch.drop_column("breed")
