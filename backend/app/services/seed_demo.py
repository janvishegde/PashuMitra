"""Demonstration data (BL-12.1) and reset (BL-12.8). Everything is fictional and labelled.

A made-up village, "Kalpanapura", with 12 households. Fixed ids make seeding repeatable and let
``reset_demo`` remove only demo rows. Names start with ``DEMO``, ear tags with ``DEMO``, and the
phone numbers (+9100000100NN) cannot belong to a real person. Vaccine dates are illustrative,
not a veterinary schedule. Refuses to run unless APP_ENV is development or test.

    python -m app.services.seed_demo                 add what is missing
    python -m app.services.seed_demo --reset         delete the demo rows and create them again
    python -m app.services.seed_demo --no-response   the asked vet does not answer (SIMULATED)
"""

import sys
import uuid
from collections.abc import Iterable
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.agents.orchestrator import record_external_response, start_agent_run
from app.core.config import get_settings
from app.db.session import get_session_factory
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
from app.models.vet_contact import VetContactAttempt
from app.schemas.agent import AgentExternalResponseRequest, AgentStartRequest
from app.services import claims as claim_service
from app.services.demo_login import set_demo_login
from app.services.households import ensure_household
from app.services.seed_vets import SIMULATED_VET_SEEDS, seed_simulated_vets

# A made-up point near Bengaluru, so the cooperative's area map has something to show.
DEMO_AREA = (13.0, 77.6)


def _fixed(prefix: str, n: int) -> uuid.UUID:
    return uuid.UUID(f"{prefix}-0000-4000-8000-{n:012x}")


# The first eight characters differ per household: the app shows them to tell households apart.
DEMO_HOUSEHOLD_IDS = tuple(_fixed(f"de0000{n:02x}", 1) for n in range(12))
DEMO_HOUSEHOLD_ID = DEMO_HOUSEHOLD_IDS[0]  # the presenter's

_PEOPLE = (
    "Savitha", "Ramesh", "Lakshmamma", "Manjunath", "Geetha", "Nagaraj",  # owners 1-6
    "Shobha", "Krishnappa", "Jayamma", "Venkatesh", "Sunitha", "Basavaraj",  # owners 7-12
    "Kiran", "Pavithra", "Suresh", "Anitha", "Mohan", "Rekha",  # other family members
)
DEMO_PHONES = tuple(f"+9100000{10000 + n}" for n in range(1, len(_PEOPLE) + 1))
PRESENTER_PHONE = DEMO_PHONES[0]  # owner of the first household
SECOND_PHONE = DEMO_PHONES[1]  # owner of the second: shows one family cannot see another's
DEMO_USER_IDS = tuple(_fixed("de00aaaa", n) for n in range(1, len(_PEOPLE) + 1))

# household, name, species, breed, age in years
_HERD: tuple[tuple[int, str, str, str, int], ...] = (
    (0, "Lakshmi", "cattle", "Jersey cross", 5), (0, "Ganga", "buffalo", "Murrah", 6),
    (0, "Nandini", "cattle", "Hallikar", 4), (0, "Kaveri", "buffalo", "Surti", 3),
    (0, "Tulsi", "cattle", "HF cross", 4),
    (1, "Gauri", "cattle", "Jersey cross", 6), (1, "Bhadra", "buffalo", "Murrah", 5),
    (2, "Kamala", "cattle", "HF cross", 3), (2, "Yamuna", "buffalo", "Surti", 7),
    (3, "Radha", "cattle", "Hallikar", 5), (3, "Sita", "cattle", "Jersey cross", 2),
    (4, "Godavari", "buffalo", "Murrah", 4), (4, "Meena", "cattle", "HF cross", 6),
    (5, "Chandra", "cattle", "Amrit Mahal", 5), (5, "Tunga", "buffalo", "Surti", 3),
    (6, "Surabhi", "cattle", "Jersey cross", 4), (6, "Sharada", "buffalo", "Murrah", 8),
    (7, "Girija", "cattle", "HF cross", 5), (7, "Parvati", "cattle", "Hallikar", 2),
    (8, "Mangala", "cattle", "Jersey cross", 7), (9, "Kapila", "cattle", "Hallikar", 6),
    (10, "Hema", "cattle", "HF cross", 3), (11, "Sarayu", "buffalo", "Murrah", 4),
)
# Cases, vaccinations and history refer to the animals above by name.
_STORY_ANIMALS = len(_HERD)

# Each family is topped up to this many animals, of mixed kinds and breeds.
ANIMALS_PER_HOUSEHOLD = 10
_MORE_NAMES = (
    "Bhoomi", "Gomati", "Saraswati", "Kamadhenu", "Ambika", "Durga", "Rohini", "Sundari",
    "Malli", "Jyothi", "Padma", "Kalyani", "Varsha", "Ahalya",
)
_MORE_BREEDS = (
    ("cattle", "Gir"), ("buffalo", "Murrah"), ("cattle", "Sahiwal"), ("cattle", "HF cross"),
    ("buffalo", "Mehsana"), ("cattle", "Hallikar"), ("cattle", "Deoni"),
    ("buffalo", "Jaffarabadi"), ("cattle", "Khillari"), ("cattle", "Jersey cross"),
    ("buffalo", "Surti"),
)


def _topped_up() -> tuple[tuple[int, str, str, str, int], ...]:
    rows: list[tuple[int, str, str, str, int]] = []
    for house in range(len(DEMO_HOUSEHOLD_IDS)):
        have = sum(1 for row in _HERD if row[0] == house)
        for i in range(ANIMALS_PER_HOUSEHOLD - have):
            species, breed = _MORE_BREEDS[(house * 3 + i) % len(_MORE_BREEDS)]
            name = _MORE_NAMES[(house * 5 + i) % len(_MORE_NAMES)]
            rows.append((house, name, species, breed, 2 + (house + i) % 7))
    return tuple(rows)


_HERD += _topped_up()
# The first two keep the ids earlier versions used.
DEMO_ANIMAL_IDS = tuple(
    uuid.UUID(f"de000000-0000-4000-8000-{0xA1 + i:012x}") for i in range(len(_HERD))
)
_ANIMAL = {row[1]: DEMO_ANIMAL_IDS[i] for i, row in enumerate(_HERD[:_STORY_ANIMALS])}

DEMO_CASE_IDS = tuple(
    uuid.UUID(f"de000000-0000-4000-8000-0000000000c{n}") for n in range(1, 9)
)
DEMO_CASE_ID = DEMO_CASE_IDS[0]
# key, animal, urgency, status, hours ago, shared area?, what the family said
_CASES = (
    ("milk_lakshmi", "Lakshmi", "see_vet_soon", "open", 5, False, "Not eating since morning."),
    ("area_bhadra", "Bhadra", "urgent", "open", 50, True, "Swollen belly, looks in pain."),
    ("area_yamuna", "Yamuna", "urgent", "open", 74, True, "Very weak and not getting up."),
    ("area_godavari", "Godavari", "urgent", "open", 98, True, "Breathing fast and not eating."),
    ("urgent_ganga", "Ganga", "urgent", "open", 1, False, "Cannot stand up, breathing fast."),
    ("milk_tulsi", "Tulsi", "see_vet_soon", "open", 26, False, "Giving less milk for two days."),
    ("leg_gauri", "Gauri", "see_vet_soon", "open", 30, False, "Limping on the back leg."),
    ("cut_radha", "Radha", "monitor", "closed", 240, False, "Small cut on the leg."),
)
_CASE = {row[0]: DEMO_CASE_IDS[i] for i, row in enumerate(_CASES)}
DEMO_AREA_CASE_IDS = tuple(_CASE[k] for k in ("area_bhadra", "area_yamuna", "area_godavari"))

# animal, vaccine, days until due (negative = overdue)
_VACCINATIONS = (
    ("Lakshmi", "FMD", 3), ("Ganga", "FMD", -4), ("Nandini", "HS", 20), ("Kaveri", "BQ", 45),
    ("Tulsi", "FMD", 75), ("Gauri", "HS", 10), ("Kamala", "FMD", -12), ("Radha", "BQ", 30),
    ("Meena", "FMD", 60), ("Chandra", "HS", 90), ("Surabhi", "FMD", 6), ("Girija", "BQ", 120),
)
# animal, event, days ago, case, check again in days, note
_HEALTH = (
    ("Nandini", "low_milk", 20, None, None, "Gave a little less milk."),
    ("Nandini", "vet_visit", 18, None, None, "The family noted a visit."),
    ("Lakshmi", "not_eating", 0, "milk_lakshmi", 1, "Left most of the morning feed."),
    ("Tulsi", "low_milk", 1, "milk_tulsi", None, "Less milk again this morning."),
)
_BREEDING = (("Nandini", "calving", 120), ("Lakshmi", "insemination", 60))
# key of the case, which vet, what is being asked
_RUNS = (
    ("milk_lakshmi", 0, "Ask a vet to visit Lakshmi, who is not eating.", False),
    ("urgent_ganga", 0, "Urgent: ask a vet to see Ganga, who cannot stand.", True),
    ("milk_tulsi", 1, "Ask a vet about Tulsi giving less milk.", False),
    ("leg_gauri", 1, "Ask a vet to look at Gauri's leg.", False),
)
# case key -> (details the family filled in, documents they ticked)
_CLAIMS: dict[str, tuple[dict[str, str | None], tuple[str, ...]]] = {
    "urgent_ganga": (
        {"insurer_name": "DEMO Insurance Co (fictional)", "policy_number": "DEMO-POL-0001"},
        ("ear_tag_photo", "policy_copy"),
    ),
    "leg_gauri": ({"insurer_name": "DEMO Insurance Co (fictional)"}, ()),
}
# Households that agreed to share a coarse location (needed for the area map and vet search).
_LOCATION_CONSENT = (0, 1, 2, 4)


class DemoNotAllowed(RuntimeError):
    """Demo data was asked for outside development or test."""


def require_demo_environment() -> None:
    settings = get_settings()
    if not settings.is_development:
        raise DemoNotAllowed(
            f"Demo data is only for development or test; APP_ENV is '{settings.app_env}'."
        )


def _add_missing(session: Session, model: Any, key: Any, **values: Any) -> int:
    if session.get(model, key) is not None:
        return 0
    session.add(model(**values))
    return 1


def _seed_people(session: Session) -> int:
    added = 0
    for household_id in DEMO_HOUSEHOLD_IDS:
        ensure_household(session, household_id)
    for i, (first, phone) in enumerate(zip(_PEOPLE, DEMO_PHONES, strict=True)):
        # Someone may have signed in with a demo number before seeding: reuse that account.
        user = session.scalar(select(User).where(User.phone == phone))
        if user is None:
            user = User(user_id=DEMO_USER_IDS[i], phone=phone,
                        display_name=f"DEMO {first} (fictional)")
            session.add(user)
            session.flush()
            added += 1
        set_demo_login(session, user, first.lower())
        household_id = DEMO_HOUSEHOLD_IDS[i if i < 12 else i - 12]
        if session.scalar(select(HouseholdMember).where(
            HouseholdMember.household_id == household_id,
            HouseholdMember.user_id == user.user_id,
        )) is None:
            session.add(HouseholdMember(household_id=household_id, user_id=user.user_id,
                                        role="owner" if i < 12 else "member"))
            added += 1
    for n in _LOCATION_CONSENT:
        if session.scalar(select(Consent).where(
            Consent.household_id == DEMO_HOUSEHOLD_IDS[n], Consent.purpose == "location_sharing",
        )) is None:
            session.add(Consent(household_id=DEMO_HOUSEHOLD_IDS[n], purpose="location_sharing",
                                granted=True))
            added += 1
    return added


def _seed_records(session: Session, now: datetime, today: date) -> int:
    added = 0
    for i, (house, name, species, breed, age) in enumerate(_HERD):
        added += _add_missing(
            session, Animal, DEMO_ANIMAL_IDS[i],
            animal_id=DEMO_ANIMAL_IDS[i], household_id=DEMO_HOUSEHOLD_IDS[house], species=species,
            name_or_label=f"DEMO {name}", gov_tag_id=f"DEMO{i + 1:04d}", breed=breed,
            sex="female", birth_date=today - timedelta(days=365 * age + 40),
            created_at=now - timedelta(days=200 - i), version=1,
        )
    session.flush()
    for key, animal, urgency, status, hours, shared_area, words in _CASES:
        added += _add_missing(
            session, Case, _CASE[key],
            case_id=_CASE[key], animal_id=_ANIMAL[animal], status=status,
            farmer_observations=f"DEMO: fictional case. {words}",
            triage_metadata={"kind": "demo", "urgency": urgency},
            area_lat=DEMO_AREA[0] if shared_area else None,
            area_lon=DEMO_AREA[1] if shared_area else None,
            created_at=now - timedelta(hours=hours), version=1,
        )
    session.flush()
    for i, (animal, vaccine, due_in) in enumerate(_VACCINATIONS):
        given = today - timedelta(days=150 + 3 * i)
        record_id = _fixed("de00bbbb", i + 1)
        added += _add_missing(
            session, VaccinationRecord, record_id,
            record_id=record_id, animal_id=_ANIMAL[animal], vaccine_name=f"{vaccine} (DEMO)",
            given_on=given, next_due_on=today + timedelta(days=due_in),
            notes="DEMO: illustrative date, not a veterinary schedule.",
            created_at=datetime(given.year, given.month, given.day, 9, tzinfo=UTC),
        )
    for i, (animal, kind, days_ago, case_key, check_in, note) in enumerate(_HEALTH):
        record_id = _fixed("de00cccc", i + 1)
        added += _add_missing(
            session, HealthEvent, record_id,
            record_id=record_id, animal_id=_ANIMAL[animal], event_type=kind,
            case_id=_CASE[case_key] if case_key else None,
            observed_on=today - timedelta(days=days_ago),
            follow_up_on=today + timedelta(days=check_in) if check_in is not None else None,
            notes=f"DEMO: {note}", created_at=now - timedelta(days=days_ago, hours=2),
        )
    for i, (animal, kind, days_ago) in enumerate(_BREEDING):
        record_id = _fixed("de00dddd", i + 1)
        added += _add_missing(
            session, BreedingRecord, record_id,
            record_id=record_id, animal_id=_ANIMAL[animal], event_type=kind,
            event_on=today - timedelta(days=days_ago), notes="DEMO: fictional record.",
            created_at=now - timedelta(days=days_ago),
        )
    return added


def _seed_workflows(session: Session) -> int:
    """Waiting approvals, one urgent request and claim drafts, made by the real services."""
    added = 0
    for case_key, vet, objective, urgent in _RUNS:
        case_id = _CASE[case_key]
        if session.scalar(select(AgentRun.run_id).where(AgentRun.case_id == case_id)):
            continue
        start_agent_run(session, AgentStartRequest(
            case_id=case_id,
            vet_id=SIMULATED_VET_SEEDS[vet].vet_id,
            objective=f"DEMO: {objective}",
            requested_action_type="vet_request_send",
            involves_personal_data=True,
            urgent_warning_signs=urgent,
            latitude=DEMO_AREA[0],
            longitude=DEMO_AREA[1],
        ))
        added += 1
    for case_key, (fields, documents) in _CLAIMS.items():
        case_id = _CASE[case_key]
        if session.scalar(select(Claim.claim_id).where(Claim.case_id == case_id)):
            continue
        claim = claim_service.create_draft(session, case_id)
        claim_service.update_draft(session, claim.claim_id, fields)
        for key in documents:
            claim_service.set_document(session, claim.claim_id, key, True)
        added += 1
    return added


def seed_demo(session: Session) -> int:
    """Create whatever part of the demo is missing. Returns the number of rows added."""
    require_demo_environment()
    if session.get_bind().dialect.name == "postgresql":
        seed_simulated_vets(session)
    now = datetime.now(UTC)
    added = _seed_people(session) + _seed_records(session, now, now.astimezone().date())
    session.commit()
    from app.services.seed_demo_roles import seed_demo_roles

    added += seed_demo_roles(session)
    return added + _seed_workflows(session)


def _demo_households(session: Session) -> set[uuid.UUID]:
    """The seeded households, plus any a demo account created while rehearsing. A household
    with even one other member is never included."""
    users = set(session.scalars(select(User.user_id).where(User.phone.in_(DEMO_PHONES))))
    mine = set(session.scalars(select(HouseholdMember.household_id)
                               .where(HouseholdMember.user_id.in_(users))))
    shared = set(session.scalars(select(HouseholdMember.household_id)
                                 .where(HouseholdMember.household_id.in_(mine),
                                        HouseholdMember.user_id.not_in(users))))
    return set(DEMO_HOUSEHOLD_IDS) | (mine - shared)


def _remove(session: Session, model: Any, column: Any, ids: Iterable[Any]) -> None:
    session.execute(delete(model).where(column.in_(list(ids))))


def reset_demo(session: Session) -> None:
    """Delete the demo households' data (and nothing else), then create the demo again."""
    require_demo_environment()
    households = _demo_households(session)
    animals = set(session.scalars(select(Animal.animal_id)
                                  .where(Animal.household_id.in_(households))))
    cases = set(session.scalars(select(Case.case_id).where(Case.animal_id.in_(animals))))
    runs = set(session.scalars(select(AgentRun.run_id).where(AgentRun.case_id.in_(cases))))
    claims = set(session.scalars(select(Claim.claim_id).where(Claim.case_id.in_(cases))))
    # Children first: not every database here enforces cascades.
    _remove(session, Approval, Approval.subject_id, [str(i) for i in runs | claims])
    _remove(session, Claim, Claim.claim_id, claims)
    _remove(session, VetContactAttempt, VetContactAttempt.run_id, runs)
    _remove(session, AgentRun, AgentRun.run_id, runs)
    for model in (HealthEvent, VaccinationRecord, BreedingRecord, AnimalPhoto):
        _remove(session, model, model.animal_id, animals)
    _remove(session, Case, Case.case_id, cases)
    _remove(session, RecordChange, RecordChange.household_id, households)
    _remove(session, Animal, Animal.animal_id, animals)
    _remove(session, Consent, Consent.household_id, households)
    _remove(session, HouseholdMember, HouseholdMember.household_id, households)
    _remove(session, Household, Household.household_id, households - set(DEMO_HOUSEHOLD_IDS))
    session.commit()
    seed_demo(session)


def vet_does_not_answer(session: Session) -> int:
    """SIMULATED: every demo request still waiting for a vet gets no answer, so the next one is
    tried. Nobody is contacted. Returns how many requests moved on."""
    require_demo_environment()
    runs = session.scalars(select(AgentRun).where(
        AgentRun.case_id.in_(DEMO_CASE_IDS), AgentRun.external_response_status == "awaiting_vet",
    )).all()
    for run in runs:
        record_external_response(session, run.run_id, AgentExternalResponseRequest(
            action_id=str((run.planned_action or {})["action_id"]),
            response="no_response",
            note="DEMO: no answer (simulated).",
        ))
    return len(runs)


def main() -> None:
    args = sys.argv[1:]
    if args not in ([], ["--reset"], ["--no-response"]):
        raise SystemExit("Usage: python -m app.services.seed_demo [--reset | --no-response]")
    try:
        require_demo_environment()
    except DemoNotAllowed as e:
        raise SystemExit(str(e)) from None
    with get_session_factory()() as session:
        if args == ["--reset"]:
            reset_demo(session)
            print("Demo data reset. Clear the app's site data on each device before using it.")
        elif args == ["--no-response"]:
            print(f"Vet requests that got no answer (SIMULATED): {vet_does_not_answer(session)}")
        else:
            print(f"Demo rows added: {seed_demo(session)}")
            from app.services.demo_activity import fill_demo_people

            print(f"Demo activity rows added: {fill_demo_people(session)}")
    print(f"Demo sign-in: {PRESENTER_PHONE}")


if __name__ == "__main__":
    main()
