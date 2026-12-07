"""Add request_hash column to sync_idempotency_keys for conflict detection.

Revision ID: 20261207_0003
Revises: 20261207_0002
Create Date: 2026-12-07 15:35:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261207_0003"
down_revision: Union[str, Sequence[str], None] = "20261207_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "sync_idempotency_keys",
        sa.Column(
            "request_hash",
            sa.String(length=64),
            nullable=False,
            server_default="",
        ),
    )


def downgrade() -> None:
    op.drop_column("sync_idempotency_keys", "request_hash")
