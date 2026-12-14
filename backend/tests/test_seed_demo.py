from pathlib import Path

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.case import Case
from app.models.household import Household
from app.services.seed_demo import DEMO_ANIMAL_IDS, reset_demo, seed_demo


def _session(tmp_path: Path):
    engine = create_engine(f"sqlite:///{tmp_path / 'd.db'}")
    Household.__table__.create(bind=engine)
    for t in (Animal, Case, AgentRun):
        t.__table__.create(bind=engine)
    return sessionmaker(bind=engine, expire_on_commit=False)()


def test_seed_is_idempotent_and_labelled(tmp_path: Path) -> None:
    with _session(tmp_path) as db:
        assert seed_demo(db) == 6  # 2 animals, 1 case, 3 outbreak-map cases
        assert seed_demo(db) == 0
        names = db.scalars(select(Animal.name_or_label)).all()
        assert names and all(n and n.startswith("DEMO") for n in names)


def test_reset_restores_demo_state_and_leaves_real_rows(tmp_path: Path) -> None:
    import uuid

    with _session(tmp_path) as db:
        seed_demo(db)
        real = uuid.uuid4()
        db.add(Animal(animal_id=real, household_id=uuid.uuid4(), species="cattle",
                      name_or_label="Real", version=1))
        db.get(Animal, DEMO_ANIMAL_IDS[0]).name_or_label = "DEMO edited"  # type: ignore[union-attr]
        db.commit()
        reset_demo(db)
        reset_demo(db)  # repeatable
        assert db.get(Animal, DEMO_ANIMAL_IDS[0]).name_or_label.startswith("DEMO Lakshmi")  # type: ignore[union-attr]
        assert db.get(Animal, real) is not None
        assert db.scalar(select(func.count()).select_from(Animal)) == 3
