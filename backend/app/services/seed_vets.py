"""Idempotent development seed data for fictional simulated vets and paravets.

Districts covered (ADR-014): Bengaluru Urban/Rural, Ramanagara, Kolar, Chikkaballapura,
Tumakuru, Mandya. All records are explicitly marked is_simulated=True and use fictional names,
placeholder contact numbers, and sample development coordinates only.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.session import get_session_factory
from app.models.vet import Vet


@dataclass(frozen=True)
class SimulatedVetSeed:
    vet_id: uuid.UUID
    name: str
    role: str
    contact_phone: str
    latitude: float
    longitude: float
    is_available: bool = True
    is_simulated: bool = True


SIMULATED_VET_SEEDS: tuple[SimulatedVetSeed, ...] = (
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000001"),
        name="Dr. Asha Demo (SIMULATED)",
        role="veterinarian",
        contact_phone="+91-00000-00001",
        latitude=12.9716,
        longitude=77.5946,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000002"),
        name="Ramesh Paravet Demo (SIMULATED)",
        role="paravet",
        contact_phone="+91-00000-00002",
        latitude=12.9850,
        longitude=77.6100,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000003"),
        name="Dr. Vikram Demo (SIMULATED)",
        role="veterinarian",
        contact_phone="+91-00000-00003",
        latitude=12.9550,
        longitude=77.5750,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000004"),
        name="Dr. Kavya Demo (SIMULATED)",
        role="veterinarian",
        contact_phone="+91-00000-00004",
        latitude=13.2257,
        longitude=77.575,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000005"),
        name="Mahesh Paravet Demo (SIMULATED)",
        role="paravet",
        contact_phone="+91-00000-00005",
        latitude=12.7159,
        longitude=77.2814,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000006"),
        name="Dr. Lakshmi Demo (SIMULATED)",
        role="veterinarian",
        contact_phone="+91-00000-00006",
        latitude=13.1362,
        longitude=78.1291,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000007"),
        name="Suresh Paravet Demo (SIMULATED)",
        role="paravet",
        contact_phone="+91-00000-00007",
        latitude=13.4355,
        longitude=77.7315,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000008"),
        name="Dr. Naveen Demo (SIMULATED)",
        role="veterinarian",
        contact_phone="+91-00000-00008",
        latitude=13.3379,
        longitude=77.1173,
    ),
    SimulatedVetSeed(
        vet_id=uuid.UUID("10000000-0000-4000-8000-000000000009"),
        name="Anitha Paravet Demo (SIMULATED)",
        role="paravet",
        contact_phone="+91-00000-00009",
        latitude=12.5218,
        longitude=76.8951,
    ),
)


def seed_simulated_vets(session: Session) -> int:
    """Insert fictional simulated vet records if not already present.

    Returns the number of newly inserted records.
    """
    inserted = 0
    for seed in SIMULATED_VET_SEEDS:
        existing = session.scalar(
            select(Vet).where(Vet.vet_id == seed.vet_id)
        )
        if existing is not None:
            continue

        point_wkt = f"SRID=4326;POINT({seed.longitude} {seed.latitude})"
        vet = Vet(
            vet_id=seed.vet_id,
            name=seed.name,
            role=seed.role,
            contact_phone=seed.contact_phone,
            location=func.ST_GeogFromText(point_wkt),
            is_available=seed.is_available,
            is_simulated=True,
        )
        session.add(vet)
        inserted += 1

    if inserted > 0:
        session.commit()
    return inserted


def main() -> None:
    session_factory = get_session_factory()
    with session_factory() as session:
        count = seed_simulated_vets(session)
        print(f"Seeded {count} simulated vet record(s).")


if __name__ == "__main__":
    main()
