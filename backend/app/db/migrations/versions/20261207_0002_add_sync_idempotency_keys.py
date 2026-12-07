"""Add sync_idempotency_keys table for server-side idempotency.

Revision ID: 20261207_0002
Revises: 20261207_0001
Create Date: 2026-12-07 15:20:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261207_0002"
down_revision: Union[str, Sequence[str], None] = "20261207_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sync_idempotency_keys",
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("queue_item_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("action_type", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("entity_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("result_status", sa.String(length=32), nullable=False),
        sa.Column("response_payload", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint(
            "idempotency_key", name=op.f("pk_sync_idempotency_keys")
        ),
    )
    op.create_index(
        op.f("ix_sync_idempotency_keys_queue_item_id"),
        "sync_idempotency_keys",
        ["queue_item_id"],
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_sync_idempotency_keys_queue_item_id"),
        table_name="sync_idempotency_keys",
    )
    op.drop_table("sync_idempotency_keys")
