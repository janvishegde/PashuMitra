"""Add vet_contact_attempts (record each contact attempt and its outcome, ADR-016).

Revision ID: 20261209_0011
Revises: 20261209_0010
Create Date: 2026-12-09 17:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0011"
down_revision: str | Sequence[str] | None = "20261209_0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "vet_contact_attempts",
        sa.Column("attempt_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("run_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("attempt_number", sa.Integer(), nullable=False),
        sa.Column("vet_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("is_simulated", sa.Boolean(), nullable=False),
        sa.Column("outcome", sa.String(24), nullable=False),
        sa.Column("note", sa.String(300), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["run_id"], ["agent_runs.run_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("attempt_id", name=op.f("pk_vet_contact_attempts")),
    )
    op.create_index("ix_vet_contact_attempts_run_id", "vet_contact_attempts", ["run_id"])


def downgrade() -> None:
    op.drop_table("vet_contact_attempts")
