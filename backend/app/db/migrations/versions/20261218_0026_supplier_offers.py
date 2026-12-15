"""Supplier offers (feed and medicine shops) and household contact requests.

Revision ID: 20261218_0026
Revises: 20261217_0025
Create Date: 2026-12-18 09:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261218_0026"
down_revision: str | Sequence[str] | None = "20261217_0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "supplier_offers",
        sa.Column("offer_id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "supplier_user_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("business_name", sa.String(120), nullable=False),
        sa.Column("area", sa.String(120), nullable=False),
        sa.Column("district", sa.String(80), nullable=False),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("headline", sa.String(120), nullable=True),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for col in ("supplier_user_id", "kind", "district", "status"):
        op.create_index(f"ix_supplier_offers_{col}", "supplier_offers", [col])
    op.create_table(
        "supplier_contacts",
        sa.Column("contact_id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "offer_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("supplier_offers.offer_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "household_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("households.household_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "requested_by",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.user_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_supplier_contacts_offer_id", "supplier_contacts", ["offer_id"])
    op.create_index("ix_supplier_contacts_household_id", "supplier_contacts", ["household_id"])


def downgrade() -> None:
    op.drop_table("supplier_contacts")
    op.drop_table("supplier_offers")
