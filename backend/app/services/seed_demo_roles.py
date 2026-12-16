"""Made-up people for every role, so the role screens can be shown (Phase 4).

Everyone here is fictional and says so in their name. Phones are +91000002xxxx, which are not
real numbers; sign in with one (development only) to see that role. Because a demo operator
exists, only that number can verify requests or approve offers. The presenter's phone is on the
cooperative list in settings.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.auth import User
from app.models.household import Household
from app.models.role import Cooperative, UserRole
from app.models.supplier import SupplierOffer
from app.models.transport import DriverProfile
from app.models.vet import Vet
from app.services.demo_login import set_demo_login
from app.services.role_forms import NOTICE_VERSION
from app.services.seed_vets import SIMULATED_VET_SEEDS

DEMO_DISTRICT = "DEMO District"
DEMO_COOPERATIVE_ID = uuid.UUID("de00c000-0000-4000-8000-000000000001")


def _id(n: int) -> uuid.UUID:
    return uuid.UUID(f"de00bbbb-0000-4000-8000-{n:012x}")


def _phone(n: int) -> str:
    return f"+9100000{20000 + n}"


# n, name, role, details, (latitude, longitude) of a driver's base
_PEOPLE: tuple[tuple[int, str, str, dict[str, str], tuple[float, float] | None], ...] = (
    (1, "Mahadevi (cooperative staff)", "cooperative_staff", {"cooperative_name": "Demo"}, None),
    (2, "Prakash (insurer)", "insurer",
     {"company": "DEMO Pashu Insurance", "designation": "Claims"}, None),
    (3, "Dr. Anand (vet)", "vet", {"council_reg_no": "DEMO-0001", "clinic_name": "DEMO Clinic",
                                   "clinic_place": "Kalpanapura"}, None),
    (4, "Rangappa (driver)", "driver", {"vehicle_type": "Pickup", "capacity_animals": "4",
                                        "service_area": "Kalpanapura"}, (13.01, 77.61)),
    (5, "Siddappa (driver)", "driver", {"vehicle_type": "Tempo", "capacity_animals": "6",
                                        "service_area": "Kalpanapura"}, (13.06, 77.60)),
    (6, "Dasappa (driver)", "driver", {"vehicle_type": "Pickup", "capacity_animals": "3",
                                       "service_area": "Far village"}, (13.14, 77.60)),
    (7, "Gokula Feeds (supplier)", "supplier",
     {"business_name": "DEMO Gokula Cattle Feed (fictional)", "supplier_type": "feed",
      "shop_area": "Kalpanapura", "phone": _phone(7)}, None),
    (8, "Vetcare Shop (supplier)", "supplier",
     {"business_name": "DEMO Kamadhenu Vet Medicals (fictional)", "supplier_type": "medicine",
      "shop_area": "Kalpanapura", "phone": _phone(8), "licence_no": "DEMO-LIC-0008"}, None),
    (9, "Operator", "operator", {}, None),
    (10, "Nandini Fodder (supplier)", "supplier",
     {"business_name": "DEMO Nandini Dry Fodder (fictional)", "supplier_type": "feed",
      "shop_area": "Halli Road", "phone": _phone(10)}, None),
    (11, "Surabhi Dairy Mix (supplier)", "supplier",
     {"business_name": "DEMO Surabhi Dairy Mix (fictional)", "supplier_type": "feed",
      "shop_area": "Market Street", "phone": _phone(11)}, None),
    (12, "Hasiru Green Fodder (supplier)", "supplier",
     {"business_name": "DEMO Hasiru Green Fodder (fictional)", "supplier_type": "feed",
      "shop_area": "Kalpanapura", "phone": _phone(12)}, None),
    (13, "Gomatha Medicals (supplier)", "supplier",
     {"business_name": "DEMO Gomatha Vet Medicals (fictional)", "supplier_type": "medicine",
      "shop_area": "Halli Road", "phone": _phone(13), "licence_no": "DEMO-LIC-0013"}, None),
    (14, "Pashu Care (supplier)", "supplier",
     {"business_name": "DEMO Pashu Care Pharmacy (fictional)", "supplier_type": "medicine",
      "shop_area": "Bus Stand", "phone": _phone(14), "licence_no": "DEMO-LIC-0014"}, None),
    (15, "Raitha Vet Stores (supplier)", "supplier",
     {"business_name": "DEMO Raitha Vet Stores (fictional)", "supplier_type": "medicine",
      "shop_area": "Market Street", "phone": _phone(15), "licence_no": "DEMO-LIC-0015"}, None),
)
# Drivers 4 and 5 agree to be on the call list; driver 6 does not.
_LISTED = {4, 5}
_OFFERS = (
    (7, "feed", "Monthly feed supply: ask about the dairy mix"),
    (8, "medicine", None),
    (10, "feed", "Dry fodder bales, delivered to your village"),
    (11, "feed", "Dairy mix for milking animals: ask for the price"),
    (12, "feed", "Green fodder, cut fresh each morning"),
    (13, "medicine", None),
    (14, "medicine", None),
    (15, "medicine", None),
)


def seed_demo_roles(session: Session) -> int:
    """Create whatever of these people, roles, offers and the cooperative is missing."""
    added = 0
    if session.get(Cooperative, DEMO_COOPERATIVE_ID) is None:
        session.add(Cooperative(cooperative_id=DEMO_COOPERATIVE_ID,
                                name="DEMO Cauvery Dairy Cooperative (fictional)",
                                district=DEMO_DISTRICT))
        added += 1
    coop_scope = DEMO_COOPERATIVE_ID
    # Sign-in names for the made-up role holders, by their number above.
    names = {1: "coop", 2: "insurer", 3: "vet", 4: "driver1", 5: "driver2", 6: "driver3",
             7: "feed", 8: "medicine", 9: "operator", 10: "feed2", 11: "feed3", 12: "feed4",
             13: "medicine2", 14: "medicine3", 15: "medicine4"}
    for n, name, role, details, base in _PEOPLE:
        user = session.scalar(select(User).where(User.phone == _phone(n)))
        if user is None:
            user = User(user_id=_id(n), phone=_phone(n), display_name=f"DEMO {name}")
            session.add(user)
            session.flush()
            added += 1
        added += set_demo_login(session, user, names[n])
        if session.scalar(select(UserRole).where(
                UserRole.user_id == user.user_id, UserRole.role == role)) is None:
            session.add(UserRole(
                user_id=user.user_id, role=role, status="active", source="demo",
                details=details, notice_version=NOTICE_VERSION,
                scope_type="cooperative" if role == "cooperative_staff" else None,
                scope_id=coop_scope if role == "cooperative_staff" else None,
            ))
            added += 1
        if base and session.scalar(
                select(DriverProfile).where(DriverProfile.user_id == user.user_id)) is None:
            session.add(DriverProfile(user_id=user.user_id, latitude=base[0], longitude=base[1],
                                      is_available=True, share_on_call_list=n in _LISTED))
            added += 1
        if role == "vet" and session.get_bind().dialect.name == "postgresql":
            vet = session.get(Vet, SIMULATED_VET_SEEDS[0].vet_id)
            if vet is not None and vet.user_id is None:
                vet.user_id = user.user_id
    for n, kind, headline in _OFFERS:
        owner = _id(n)
        if session.scalar(select(SupplierOffer).where(
                SupplierOffer.supplier_user_id == owner)) is None:
            details = next(p[3] for p in _PEOPLE if p[0] == n)
            session.add(SupplierOffer(
                supplier_user_id=owner, kind=kind, business_name=details["business_name"],
                area=details["shop_area"], district=DEMO_DISTRICT, phone=details["phone"],
                headline=headline, status="active", is_demo=True))
            added += 1
    # The first six demo households chose to share counts with the demo cooperative.
    from app.services.seed_demo import DEMO_HOUSEHOLD_IDS

    for hid in DEMO_HOUSEHOLD_IDS[:6]:
        household = session.get(Household, hid)
        if household is not None and household.cooperative_id is None:
            household.cooperative_id = DEMO_COOPERATIVE_ID
            added += 1
    session.commit()
    return added
