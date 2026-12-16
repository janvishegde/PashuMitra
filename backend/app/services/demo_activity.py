"""Made-up history for every role, so no screen is empty in a demonstration: trips that were
accepted and completed, cases sent to a vet, families asking a shop, claims, and requests an
operator has to check. Everything is labelled DEMO and SIMULATED, and nobody is contacted.

    python -m app.services.demo_activity                 the seeded demo people
    python -m app.services.demo_activity name [name ...] also your own accounts, by username

Development only. Running it again adds nothing twice.
"""

import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_session_factory
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.animal_records import VaccinationRecord
from app.models.auth import HouseholdMember, User
from app.models.case import Case
from app.models.claim import Claim
from app.models.household import Household
from app.models.role import UserRole, VetNote
from app.models.supplier import SupplierContact, SupplierOffer
from app.models.transport import DriverProfile, TransportOffer, TransportRequest
from app.models.vet import Vet
from app.models.vet_contact import VetContactAttempt
from app.services.claims import build_payload
from app.services.households import ensure_household
from app.services.role_forms import NOTICE_VERSION
from app.services.seed_demo import DEMO_AREA, DEMO_HOUSEHOLD_IDS, require_demo_environment
from app.services.seed_demo_roles import DEMO_COOPERATIVE_ID, DEMO_DISTRICT

_SPACE = uuid.UUID("de00ac71-0000-4000-8000-000000000000")
_HERD = (("cattle", "Gir"), ("cattle", "Sahiwal"), ("cattle", "HF cross"), ("cattle", "Hallikar"),
         ("cattle", "Jersey cross"), ("cattle", "Deoni"), ("buffalo", "Murrah"),
         ("buffalo", "Surti"), ("buffalo", "Mehsana"), ("buffalo", "Jaffarabadi"))
_NAMES = ("Lakshmi", "Gauri", "Nandini", "Ganga", "Tulsi", "Kamala", "Yamuna", "Radha",
          "Kaveri", "Bhoomi")


def _id(*parts: object) -> uuid.UUID:
    return uuid.uuid5(_SPACE, ":".join(str(p) for p in parts))


def _add(session: Session, model: Any, key: uuid.UUID, **values: Any) -> int:
    if session.get(model, key) is not None:
        return 0
    session.add(model(**values))
    session.flush()
    return 1


def _herd(session: Session, user: User) -> tuple[uuid.UUID, list[Animal], int]:
    """The person's household, topped up to ten animals if it has none."""
    member = session.scalars(select(HouseholdMember).where(
        HouseholdMember.user_id == user.user_id, HouseholdMember.role == "owner")).first()
    added = 0
    if member is None:
        hid = _id("household", user.user_id)
        ensure_household(session, hid)
        member = HouseholdMember(household_id=hid, user_id=user.user_id, role="owner")
        session.add(member)
        session.flush()
        added += 1
    hid = member.household_id
    animals = list(session.scalars(select(Animal).where(
        Animal.household_id == hid, Animal.deleted_at.is_(None))))
    if not animals:
        tag = hid.int % 9000 + 1000
        for i, (species, breed) in enumerate(_HERD):
            added += _add(
                session, Animal, _id("animal", hid, i), animal_id=_id("animal", hid, i),
                household_id=hid, species=species, breed=breed, sex="female",
                name_or_label=f"DEMO {_NAMES[i]}", gov_tag_id=f"DEMO{tag}{i:02d}",
                birth_date=date.today() - timedelta(days=365 * (3 + i % 5)), version=1,
            )
            animals.append(session.get_one(Animal, _id("animal", hid, i)))
        for i, (vaccine, due) in enumerate((("FMD", 5), ("HS", 40), ("BQ", -3))):
            added += _add(
                session, VaccinationRecord, _id("vaccine", hid, i),
                record_id=_id("vaccine", hid, i),
                animal_id=animals[i].animal_id, vaccine_name=f"{vaccine} (DEMO)",
                given_on=date.today() - timedelta(days=150),
                next_due_on=date.today() + timedelta(days=due), notes="DEMO: illustrative date.",
            )
    household = session.get_one(Household, hid)
    if household.cooperative_id is None:
        household.cooperative_id = DEMO_COOPERATIVE_ID
        added += 1
    return hid, sorted(animals, key=lambda a: str(a.animal_id)), added


def _case(session: Session, animal: Animal, key: str, status: str, urgency: str,
          words: str, hours: int) -> tuple[Case, int]:
    cid = _id("case", animal.animal_id, key)
    added = _add(
        session, Case, cid, case_id=cid, animal_id=animal.animal_id, status=status,
        farmer_observations=f"DEMO: fictional case. {words}",
        triage_metadata={"kind": "demo", "urgency": urgency},
        area_lat=DEMO_AREA[0], area_lon=DEMO_AREA[1],
        created_at=datetime.now(UTC) - timedelta(hours=hours), version=1,
    )
    return session.get_one(Case, cid), added


def _demo_driver(session: Session) -> User | None:
    return session.scalar(select(User).where(User.username == "driver1"))


def _trips(session: Session, hid: uuid.UUID, driver: User, owner: User | None) -> int:
    """One completed trip, one accepted and on the way, one waiting for the driver's answer."""
    added = 0
    for key, status, offer, days, count in (
        ("done", "delivered", "accepted", 6, 2),
        ("now", "on_the_way", "accepted", 0, 1),
        ("new", "searching", "offered", 0, 3),
        ("older", "delivered", "accepted", 12, 1),
        ("oldest", "delivered", "accepted", 21, 4),
    ):
        rid = _id("trip", hid, driver.user_id, key)
        when = datetime.now(UTC) - timedelta(days=days, hours=1)
        added += _add(
            session, TransportRequest, rid, request_id=rid, household_id=hid,
            requested_by=owner.user_id if owner else None, animal_count=count,
            note="DEMO: take to the veterinary hospital.", urgent=False,
            pickup_label="DEMO Kalpanapura, near the milk booth", pickup_lat=DEMO_AREA[0],
            pickup_lon=DEMO_AREA[1], contact_phone=owner.phone if owner else "+910000010001",
            status=status, radius_km=10, version=2,
            assigned_driver_id=driver.user_id if offer == "accepted" else None,
            created_at=when, updated_at=when + timedelta(minutes=40),
        )
        oid = _id("offer", rid, driver.user_id)
        added += _add(
            session, TransportOffer, oid, offer_id=oid, request_id=rid, driver_id=driver.user_id,
            distance_km=2.4, status=offer, created_at=when,
            responded_at=when + timedelta(minutes=5) if offer == "accepted" else None,
        )
    return added


def _vet_entry(session: Session, user: User) -> tuple[Vet | None, int]:
    if session.get_bind().dialect.name != "postgresql":
        return None, 0
    vet = session.scalars(select(Vet).where(Vet.user_id == user.user_id)).first()
    if vet is not None:
        return vet, 0
    vet = Vet(
        vet_id=_id("vet", user.user_id), name="DEMO Dr. (fictional vet)", role="veterinarian",
        contact_phone=user.phone, user_id=user.user_id, is_simulated=True, is_available=True,
        location=f"SRID=4326;POINT({DEMO_AREA[1]} {DEMO_AREA[0]})",
    )
    session.add(vet)
    session.flush()
    return vet, 1


def _vet_cases(session: Session, user: User) -> int:
    """Cases sent to this vet: one seen and recorded, one still waiting for an answer."""
    vet, added = _vet_entry(session, user)
    if vet is None:
        return 0
    animals = list(session.scalars(select(Animal).where(
        Animal.household_id == DEMO_HOUSEHOLD_IDS[2], Animal.deleted_at.is_(None))
        .order_by(Animal.gov_tag_id).limit(5)))
    for animal, key, outcome, words in zip(
        animals, ("seen", "waiting", "seen2", "seen3", "waiting2"),
        ("accepted", "pending", "accepted", "accepted", "pending"),
        ("Limping on the front leg.", "Not eating since last evening.",
         "Giving less milk for two days.", "A small cut near the hoof.",
         "Coughing since this morning."), strict=False,
    ):
        case, more = _case(session, animal, f"vet-{user.user_id}-{key}",
                           "closed" if outcome == "accepted" else "open", "see_vet_soon",
                           words, 30 if outcome == "accepted" else 3)
        added += more
        run = _id("run", case.case_id)
        added += _add(
            session, AgentRun, run, run_id=run, case_id=case.case_id, animal_id=animal.animal_id,
            current_state="COMPLETED", objective="DEMO: ask a vet to look (SIMULATED).",
            executed_action_ids=[], action_history=[], approval_status="approved",
            external_response_status="vet_accepted" if outcome == "accepted" else "awaiting_vet",
        )
        attempt = _id("attempt", run)
        added += _add(
            session, VetContactAttempt, attempt, attempt_id=attempt, run_id=run,
            attempt_number=1, vet_id=vet.vet_id, is_simulated=True, outcome=outcome,
        )
        if outcome == "accepted":
            note = _id("note", case.case_id)
            added += _add(
                session, VetNote, note, note_id=note, case_id=case.case_id,
                vet_user_id=user.user_id, kind="diagnosis",
                text="DEMO sample note, not real advice: visited and checked the animal.",
            )
    return added


def _shop(session: Session, user: User, details: dict[str, Any]) -> int:
    """A live listing and two families whose owner agreed to be contacted."""
    offer = session.scalars(select(SupplierOffer).where(
        SupplierOffer.supplier_user_id == user.user_id,
        SupplierOffer.status == "active")).first()
    added = 0
    if offer is None:
        kind = details.get("supplier_type") or "feed"
        offer = SupplierOffer(
            offer_id=_id("shop", user.user_id), supplier_user_id=user.user_id, kind=kind,
            business_name=f"DEMO {details.get('business_name') or 'Shop'} (fictional)",
            area=details.get("shop_area") or "Kalpanapura", district=DEMO_DISTRICT,
            phone=user.phone, status="active", is_demo=True,
            headline="DEMO: ask about this week's stock" if kind == "feed" else None,
        )
        session.add(offer)
        session.flush()
        added += 1
    for i in (0, 1):
        owner = session.scalars(select(HouseholdMember).where(
            HouseholdMember.household_id == DEMO_HOUSEHOLD_IDS[i],
            HouseholdMember.role == "owner")).first()
        if owner is None:
            continue
        cid = _id("contact", offer.offer_id, i)
        added += _add(
            session, SupplierContact, cid, contact_id=cid, offer_id=offer.offer_id,
            household_id=DEMO_HOUSEHOLD_IDS[i], requested_by=owner.user_id, status="approved",
            decided_at=datetime.now(UTC) - timedelta(days=1 + i),
        )
    return added


def _claim(session: Session, animal: Animal) -> int:
    case, added = _case(session, animal, "claim", "closed", "urgent", "Could not stand up.", 400)
    cid = _id("claim", case.case_id)
    payload = build_payload(case, animal)
    payload["family_input"]["insurer_name"] = "DEMO Pashu Insurance (fictional)"
    return added + _add(
        session, Claim, cid, claim_id=cid, case_id=case.case_id, animal_id=animal.animal_id,
        status="submitted_simulated", payload=payload,
        simulated_reference=f"SIM-{str(cid)[:8].upper()}",
    )


def _waiting_for_operator(session: Session) -> int:
    added = 0
    for n, name, role, details in (
        (31, "Basappa (new driver)", "driver",
         {"vehicle_type": "Tempo", "capacity_animals": "5", "service_area": "Halli Road"}),
        (32, "Dr. Meera (new vet)", "vet",
         {"council_reg_no": "DEMO-0032", "clinic_name": "DEMO Clinic",
          "clinic_place": "Kalpanapura"}),
    ):
        uid = _id("applicant", n)
        added += _add(session, User, uid, user_id=uid, phone=f"+9100000300{n}",
                      display_name=f"DEMO {name}")
        rid = _id("application", n)
        added += _add(
            session, UserRole, rid, role_id=rid, user_id=uid, role=role, status="pending",
            source="demo", details=details, notice_version=NOTICE_VERSION,
        )
    pending = _id("pending-offer")
    added += _add(
        session, SupplierOffer, pending, offer_id=pending, supplier_user_id=None, kind="feed",
        business_name="DEMO Sri Feeds (fictional)", area="Halli Road", district=DEMO_DISTRICT,
        phone="+910000030099", status="pending", is_demo=True,
        headline="DEMO: mineral mixture now in stock",
    )
    return added


def fill(session: Session, user: User) -> int:
    """Give one account the history that fits whatever it is."""
    require_demo_environment()
    roles = list(session.scalars(select(UserRole).where(
        UserRole.user_id == user.user_id, UserRole.status == "active")))
    names = {r.role for r in roles}
    added = 0
    if not names:  # a household
        hid, animals, added = _herd(session, user)
        driver = _demo_driver(session)
        if driver is not None:
            added += _trips(session, hid, driver, user)
        added += _claim(session, animals[-1])
    for r in roles:
        if r.role == "driver":
            profile = session.scalars(select(DriverProfile).where(
                DriverProfile.user_id == user.user_id)).first()
            if profile is None:
                session.add(DriverProfile(
                    user_id=user.user_id, latitude=DEMO_AREA[0], longitude=DEMO_AREA[1],
                    is_available=True, share_on_call_list=True))
                added += 1
            added += _trips(session, DEMO_HOUSEHOLD_IDS[1], user, None)
        elif r.role == "vet":
            added += _vet_cases(session, user)
        elif r.role == "supplier":
            added += _shop(session, user, dict(r.details or {}))
        elif r.role == "cooperative_staff" and r.scope_id is None:
            r.scope_type, r.scope_id = "cooperative", DEMO_COOPERATIVE_ID
            added += 1
        elif r.role == "operator":
            added += _waiting_for_operator(session)
    session.commit()
    return added


def fill_demo_people(session: Session, extra: tuple[str, ...] = ()) -> int:
    require_demo_environment()
    wanted = ("savitha", "driver1", "vet", "feed", "medicine", "coop", "operator", "insurer",
              *extra)
    added = 0
    for name in wanted:
        user = session.scalar(select(User).where(User.username == name))
        if user is None:
            if name in extra:
                print(f"No account called {name}.")
            continue
        added += fill(session, user)
    return added


def main() -> None:
    with get_session_factory()() as session:
        print(f"Demo activity rows added: {fill_demo_people(session, tuple(sys.argv[1:]))}")


if __name__ == "__main__":
    main()
