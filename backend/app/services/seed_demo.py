"""Demonstration data (BL-12.1) and reset (BL-12.8). Everything is fictional and labelled.

Fixed ids make seeding idempotent and let ``reset_demo`` remove exactly what it created.
Demo animals are named ``DEMO ...`` and tags start with ``DEMO``. Nothing here is real.
"""

import uuid

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.db.session import get_session_factory
from app.models.animal import Animal
from app.models.case import Case
from app.services.households import ensure_household

DEMO_HOUSEHOLD_ID = uuid.UUID("de000000-0000-4000-8000-000000000001")
DEMO_ANIMAL_IDS = (
    uuid.UUID("de000000-0000-4000-8000-0000000000a1"),
    uuid.UUID("de000000-0000-4000-8000-0000000000a2"),
)
DEMO_CASE_ID = uuid.UUID("de000000-0000-4000-8000-0000000000c1")
# Extra fictional cases with a made-up area near Bengaluru so the outbreak map has a cell.
DEMO_AREA_CASE_IDS = tuple(
    uuid.UUID(f"de000000-0000-4000-8000-0000000000c{n}") for n in (2, 3, 4)
)
DEMO_AREA = (13.0, 77.6)


def seed_demo(session: Session) -> int:
    """Create the demo household's animals and one case if missing. Returns rows added."""
    added = 0
    animals = (
        (DEMO_ANIMAL_IDS[0], "DEMO Lakshmi (fictional cow)", "DEMO0001"),
        (DEMO_ANIMAL_IDS[1], "DEMO Ganga (fictional buffalo)", "DEMO0002"),
    )
    ensure_household(session, DEMO_HOUSEHOLD_ID)
    for animal_id, name, tag in animals:
        if session.get(Animal, animal_id) is None:
            session.add(
                Animal(
                    animal_id=animal_id,
                    household_id=DEMO_HOUSEHOLD_ID,
                    species="buffalo" if "buffalo" in name else "cattle",
                    name_or_label=name,
                    gov_tag_id=tag,
                    version=1,
                )
            )
            added += 1
    session.flush()
    if session.get(Case, DEMO_CASE_ID) is None:
        session.add(
            Case(
                case_id=DEMO_CASE_ID,
                animal_id=DEMO_ANIMAL_IDS[0],
                farmer_observations="DEMO: fictional case. Not eating since morning.",
                triage_metadata={"kind": "demo", "urgency": "see_vet_soon"},
                version=1,
            )
        )
        added += 1
    for case_id in DEMO_AREA_CASE_IDS:
        if session.get(Case, case_id) is None:
            session.add(
                Case(
                    case_id=case_id,
                    animal_id=DEMO_ANIMAL_IDS[1],
                    farmer_observations="DEMO: fictional case for the outbreak map.",
                    triage_metadata={"kind": "demo", "urgency": "urgent"},
                    area_lat=DEMO_AREA[0],
                    area_lon=DEMO_AREA[1],
                    version=1,
                )
            )
            added += 1
    session.commit()
    return added


def reset_demo(session: Session) -> None:
    """Delete exactly the demo rows (cases first), then re-create them."""
    session.execute(delete(Case).where(Case.animal_id.in_(DEMO_ANIMAL_IDS)))
    session.execute(delete(Animal).where(Animal.animal_id.in_(DEMO_ANIMAL_IDS)))
    session.commit()
    seed_demo(session)


def main() -> None:
    import sys

    with get_session_factory()() as session:
        if "--reset" in sys.argv:
            reset_demo(session)
            print("Demo data reset.")
        else:
            print(f"Demo rows added: {seed_demo(session)}")


if __name__ == "__main__":
    main()
