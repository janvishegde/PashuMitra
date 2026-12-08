"""Replace last-write-wins with version-based concurrency (ADR-015 replacement).

Adds ``version`` to animals and cases, drops ``client_changed_at``, and adds the
``sync_conflicts`` table that preserves rejected client changes.

Revision ID: 20261209_0009
Revises: 20261209_0008
Create Date: 2026-12-09 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261209_0009"
down_revision: str | Sequence[str] | None = "20261209_0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("animals", "cases"):
        op.add_column(
            table, sa.Column("version", sa.Integer(), nullable=False, server_default="1")
        )
        op.drop_column(table, "client_changed_at")
    op.create_table(
        "sync_conflicts",
        sa.Column("conflict_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("entity_type", sa.String(32), nullable=False),
        sa.Column("entity_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("queue_item_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("base_version", sa.Integer(), nullable=True),
        sa.Column("server_version", sa.Integer(), nullable=False),
        sa.Column("client_payload", sa.JSON(), nullable=False),
        sa.Column("server_snapshot", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("conflict_id", name=op.f("pk_sync_conflicts")),
    )
    op.create_index("ix_sync_conflicts_entity_type", "sync_conflicts", ["entity_type"])
    op.create_index("ix_sync_conflicts_entity_id", "sync_conflicts", ["entity_id"])
    op.create_index("ix_sync_conflicts_status", "sync_conflicts", ["status"])


def downgrade() -> None:
    op.drop_table("sync_conflicts")
    for table in ("animals", "cases"):
        op.add_column(
            table, sa.Column("client_changed_at", sa.DateTime(timezone=True), nullable=True)
        )
        op.drop_column(table, "version")
