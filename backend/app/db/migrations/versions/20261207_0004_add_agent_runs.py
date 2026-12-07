"""Add agent_runs table for deterministic agent state machine persistence.

Revision ID: 20261207_0004
Revises: 20261207_0003
Create Date: 2026-12-07 15:44:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261207_0004"
down_revision: Union[str, Sequence[str], None] = "20261207_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "agent_runs",
        sa.Column("run_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("case_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("animal_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("current_state", sa.String(length=40), nullable=False),
        sa.Column("objective", sa.Text(), nullable=False),
        sa.Column("planned_action", sa.JSON(), nullable=True),
        sa.Column("executed_action_ids", sa.JSON(), nullable=False),
        sa.Column("action_history", sa.JSON(), nullable=False),
        sa.Column("approval_required", sa.Boolean(), nullable=False),
        sa.Column("approval_status", sa.String(length=32), nullable=False),
        sa.Column("approved_action_id", sa.String(length=64), nullable=True),
        sa.Column("retry_count", sa.Integer(), nullable=False),
        sa.Column("retry_limit", sa.Integer(), nullable=False),
        sa.Column(
            "external_response_status", sa.String(length=40), nullable=False
        ),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.animal_id"],
            name=op.f("fk_agent_runs_animal_id_animals"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["case_id"],
            ["cases.case_id"],
            name=op.f("fk_agent_runs_case_id_cases"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("run_id", name=op.f("pk_agent_runs")),
    )
    op.create_index(op.f("ix_agent_runs_case_id"), "agent_runs", ["case_id"])
    op.create_index(
        op.f("ix_agent_runs_animal_id"), "agent_runs", ["animal_id"]
    )
    op.create_index(
        op.f("ix_agent_runs_current_state"), "agent_runs", ["current_state"]
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_agent_runs_current_state"), table_name="agent_runs")
    op.drop_index(op.f("ix_agent_runs_animal_id"), table_name="agent_runs")
    op.drop_index(op.f("ix_agent_runs_case_id"), table_name="agent_runs")
    op.drop_table("agent_runs")
