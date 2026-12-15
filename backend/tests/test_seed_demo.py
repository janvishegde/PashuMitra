import uuid
from collections import Counter
from pathlib import Path

import pytest
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.animal_photo import AnimalPhoto
from app.models.animal_records import BreedingRecord, HealthEvent, VaccinationRecord
from app.models.approval import Approval
from app.models.auth import HouseholdMember, User
from app.models.case import Case
from app.models.claim import Claim
from app.models.consent import Consent
from app.models.household import Household
from app.models.record_change import RecordChange
from app.models.role import Cooperative, RoleAudit, UserRole
from app.models.supplier import SupplierOffer
from app.models.transport import DriverProfile
from app.models.vet_contact import VetContactAttempt
from app.services import seed_demo as demo
from app.services.seed_vets import SIMULATED_VET_SEEDS

TABLES = (
    Cooperative, DriverProfile, SupplierOffer, UserRole, RoleAudit,
    Household, User, HouseholdMember, Animal, Case, AgentRun, VetContactAttempt, Approval, Claim,
    Consent, VaccinationRecord, BreedingRecord, HealthEvent, AnimalPhoto, RecordChange,
)


@pytest.fixture()
def db(tmp_path: Path):
    engine = create_engine(f"sqlite:///{tmp_path / 'd.db'}")
    for model in TABLES:
        model.__table__.create(bind=engine)
    with engine.begin() as conn:  # the real vets table needs PostGIS; only names are read here
        conn.execute(text("CREATE TABLE vets (vet_id CHAR(32) PRIMARY KEY, name TEXT)"))
        for vet in SIMULATED_VET_SEEDS[:2]:
            conn.execute(text("INSERT INTO vets VALUES (:i, :n)"),
                         {"i": vet.vet_id.hex, "n": vet.name})
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        yield session


def _count(db: Session, model: type) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def test_the_dataset_has_the_planned_size_and_is_labelled(db: Session) -> None:
    demo.seed_demo(db)
    assert (_count(db, Household), _count(db, User), _count(db, Animal), _count(db, Case)) == (
        12, 26, 23, 8,  # 18 family members and 8 made-up people holding other roles
    )
    assert (_count(db, VaccinationRecord), _count(db, Claim)) == (12, 2)
    states = Counter(db.scalars(select(AgentRun.current_state)))
    assert states["WAITING_FOR_APPROVAL"] == 3
    assert states["WAITING_FOR_EXTERNAL_RESPONSE"] == 1
    assert all(a.startswith("DEMO ") for a in db.scalars(select(Animal.name_or_label)))
    assert all(u.startswith("DEMO ") for u in db.scalars(select(User.display_name)))
    assert all(p.startswith("+9100000") for p in db.scalars(select(User.phone)))
    assert {a for a in db.scalars(select(Animal.species))} == {"cattle", "buffalo"}


def test_every_record_belongs_to_the_right_household(db: Session) -> None:
    demo.seed_demo(db)
    animals = {a.animal_id: a for a in db.scalars(select(Animal))}
    households = set(db.scalars(select(Household.household_id)))
    assert {a.household_id for a in animals.values()} == households
    cases = {c.case_id: c for c in db.scalars(select(Case))}
    assert all(c.animal_id in animals for c in cases.values())
    assert all(r.animal_id == cases[r.case_id].animal_id for r in db.scalars(select(AgentRun)))
    assert all(c.animal_id == cases[c.case_id].animal_id for c in db.scalars(select(Claim)))
    for event in db.scalars(select(HealthEvent)):
        assert event.case_id is None or cases[event.case_id].animal_id == event.animal_id
    # The presenter belongs to exactly one household, as its owner.
    presenter = db.scalar(select(User).where(User.phone == demo.PRESENTER_PHONE))
    mine = db.scalars(select(HouseholdMember)
                      .where(HouseholdMember.user_id == presenter.user_id)).all()
    assert [(m.household_id, m.role) for m in mine] == [(demo.DEMO_HOUSEHOLD_ID, "owner")]


def test_seeding_again_adds_nothing(db: Session) -> None:
    assert demo.seed_demo(db) > 0
    assert demo.seed_demo(db) == 0


def test_every_role_has_a_made_up_person_and_nobody_is_operator(db: Session) -> None:
    demo.seed_demo(db)
    held = {(r.role, r.status) for r in db.scalars(select(UserRole))}
    assert {("cooperative_staff", "active"), ("insurer", "active"), ("vet", "active"),
            ("driver", "active"), ("supplier", "active")} <= held
    assert not {r for r, _ in held} & {"operator", "knowledge_admin"}
    offers = list(db.scalars(select(SupplierOffer)))
    assert {o.kind for o in offers} == {"feed", "medicine"} and all(o.is_demo for o in offers)
    assert all(o.headline is None for o in offers if o.kind == "medicine")
    assert all("fictional" in o.business_name for o in offers)
    assert _count(db, DriverProfile) == 3


def test_an_account_made_before_seeding_is_reused(db: Session) -> None:
    db.add(User(user_id=uuid.uuid4(), phone=demo.PRESENTER_PHONE))
    db.commit()
    demo.seed_demo(db)
    assert _count(db, User) == 26


def test_reset_restores_the_demo_and_leaves_real_rows(db: Session) -> None:
    demo.seed_demo(db)
    presenter = db.scalar(select(User).where(User.phone == demo.PRESENTER_PHONE))
    # A real family, and a household the presenter claimed while rehearsing.
    real_home, rehearsal_home = uuid.uuid4(), uuid.uuid4()
    real_animal, extra_animal = uuid.uuid4(), uuid.uuid4()
    real_user = User(user_id=uuid.uuid4(), phone="+919812345678")
    db.add_all([Household(household_id=real_home), Household(household_id=rehearsal_home),
                real_user])
    db.add_all([
        HouseholdMember(household_id=real_home, user_id=real_user.user_id, role="owner"),
        # Even a demo account inside someone else's household must not put it at risk.
        HouseholdMember(household_id=real_home, user_id=presenter.user_id, role="member"),
        HouseholdMember(household_id=rehearsal_home, user_id=presenter.user_id, role="owner"),
        Animal(animal_id=real_animal, household_id=real_home, species="cattle",
               name_or_label="Real", version=1),
        Animal(animal_id=extra_animal, household_id=rehearsal_home, species="cattle",
               name_or_label="Added in rehearsal", version=1),
    ])
    db.get(Animal, demo.DEMO_ANIMAL_IDS[0]).name_or_label = "DEMO edited"
    db.commit()

    demo.reset_demo(db)
    demo.reset_demo(db)  # repeatable

    assert db.get(Animal, demo.DEMO_ANIMAL_IDS[0]).name_or_label == "DEMO Lakshmi"
    assert db.get(Animal, real_animal) is not None
    assert db.get(Household, real_home) is not None
    assert db.get(Animal, extra_animal) is None
    assert db.get(Household, rehearsal_home) is None
    assert _count(db, Animal) == 24
    assert _count(db, Claim) == 2 and _count(db, AgentRun) == 4


def test_the_asked_vet_not_answering_moves_to_the_next_attempt(db: Session) -> None:
    demo.seed_demo(db)
    assert demo.vet_does_not_answer(db) == 1
    urgent = db.scalar(select(AgentRun)
                       .where(AgentRun.external_response_status == "awaiting_vet"))
    assert urgent is not None and urgent.retry_count == 1
    assert any(e["event"] == "next_vet_selected" for e in urgent.action_history)


@pytest.mark.parametrize("action", [demo.seed_demo, demo.reset_demo, demo.vet_does_not_answer])
def test_refused_in_production(db: Session, monkeypatch: pytest.MonkeyPatch, action) -> None:
    monkeypatch.setattr(get_settings(), "app_env", "production")
    with pytest.raises(demo.DemoNotAllowed):
        action(db)
    assert _count(db, Animal) == 0
