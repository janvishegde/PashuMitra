"""Add agent_runs.context (case memory and executor results).

Revision ID: 20261209_0014
Revises: 20261209_0013
Create Date: 2026-12-09 21:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0014"
down_revision: str | Sequence[str] | None = "20261209_0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("agent_runs", sa.Column("context", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("agent_runs", "context")
