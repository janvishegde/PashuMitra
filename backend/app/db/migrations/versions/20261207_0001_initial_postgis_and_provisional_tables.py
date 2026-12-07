"""Initial PostGIS extension and provisional Animal, Vet, Case tables.

Revision ID: 20261207_0001
Revises:
Create Date: 2026-12-07 15:15:00
"""

from typing import Sequence, Union

from alembic import op
import geoalchemy2
import sqlalchemy as sa

revision: str = "20261207_0001"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

    op.create_table(
        "animals",
        sa.Column("animal_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("household_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("species", sa.String(length=50), nullable=False),
        sa.Column("name_or_label", sa.String(length=120), nullable=True),
        sa.Column("gov_tag_id", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("animal_id", name=op.f("pk_animals")),
    )
    op.create_index(op.f("ix_animals_household_id"), "animals", ["household_id"])
    op.create_index(op.f("ix_animals_species"), "animals", ["species"])
    op.create_index(op.f("ix_animals_gov_tag_id"), "animals", ["gov_tag_id"])

    op.create_table(
        "vets",
        sa.Column("vet_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("contact_phone", sa.String(length=32), nullable=False),
        sa.Column(
            "location",
            geoalchemy2.types.Geography(
                geometry_type="POINT",
                srid=4326,
                from_text="ST_GeogFromText",
                name="geography",
            ),
            nullable=False,
        ),
        sa.Column("is_available", sa.Boolean(), nullable=False),
        sa.Column("is_simulated", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("vet_id", name=op.f("pk_vets")),
    )
    op.create_index(op.f("ix_vets_role"), "vets", ["role"])
    op.create_index(op.f("ix_vets_is_available"), "vets", ["is_available"])
    op.create_index(op.f("ix_vets_is_simulated"), "vets", ["is_simulated"])

    op.create_table(
        "cases",
        sa.Column("case_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("animal_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("farmer_observations", sa.Text(), nullable=False),
        sa.Column("triage_metadata", sa.JSON(), nullable=True),
        sa.Column("assigned_vet_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("family_approval_status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["animal_id"],
            ["animals.animal_id"],
            name=op.f("fk_cases_animal_id_animals"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_vet_id"],
            ["vets.vet_id"],
            name=op.f("fk_cases_assigned_vet_id_vets"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("case_id", name=op.f("pk_cases")),
    )
    op.create_index(op.f("ix_cases_animal_id"), "cases", ["animal_id"])
    op.create_index(op.f("ix_cases_status"), "cases", ["status"])
    op.create_index(op.f("ix_cases_assigned_vet_id"), "cases", ["assigned_vet_id"])
    op.create_index(
        op.f("ix_cases_family_approval_status"),
        "cases",
        ["family_approval_status"],
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_cases_family_approval_status"), table_name="cases")
    op.drop_index(op.f("ix_cases_assigned_vet_id"), table_name="cases")
    op.drop_index(op.f("ix_cases_status"), table_name="cases")
    op.drop_index(op.f("ix_cases_animal_id"), table_name="cases")
    op.drop_table("cases")

    op.drop_index(op.f("ix_vets_is_simulated"), table_name="vets")
    op.drop_index(op.f("ix_vets_is_available"), table_name="vets")
    op.drop_index(op.f("ix_vets_role"), table_name="vets")
    op.drop_table("vets")

    op.drop_index(op.f("ix_animals_gov_tag_id"), table_name="animals")
    op.drop_index(op.f("ix_animals_species"), table_name="animals")
    op.drop_index(op.f("ix_animals_household_id"), table_name="animals")
    op.drop_table("animals")
