"""Add the households table and point every household_id column at it.

Existing rows are kept: a household is created for every id already in use.

Revision ID: 20261214_0020
Revises: 20261210_0019
Create Date: 2026-12-14 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261214_0020"
down_revision: str | Sequence[str] | None = "20261210_0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("animals", "household_members", "consents", "animal_photos", "record_changes")


def _fk(table: str) -> str:
    return f"fk_{table}_household_id_households"


def upgrade() -> None:
    op.create_table(
        "households",
        sa.Column("household_id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    union = " UNION ".join(f"SELECT household_id FROM {table}" for table in TABLES)
    op.execute(f"INSERT INTO households (household_id) {union}")
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            batch.create_foreign_key(_fk(table), "households", ["household_id"], ["household_id"])


def downgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            batch.drop_constraint(_fk(table), type_="foreignkey")
    op.drop_table("households")
