"""Allow only one unfinished agent run per case.

Revision ID: 20261208_0006
Revises: 20261208_0005
Create Date: 2026-12-08 21:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261208_0006"
down_revision: str | Sequence[str] | None = "20261208_0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_WHERE = sa.text("current_state NOT IN ('COMPLETED','ESCALATED','FAILED')")


def upgrade() -> None:
    op.create_index(
        "uq_agent_runs_one_active_per_case",
        "agent_runs",
        ["case_id"],
        unique=True,
        postgresql_where=_WHERE,
    )


def downgrade() -> None:
    op.drop_index("uq_agent_runs_one_active_per_case", table_name="agent_runs")
