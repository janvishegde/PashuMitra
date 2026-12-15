"""What each role is asked for when someone requests it.

Only what the role needs. No identity-document numbers (Aadhaar and the like) and no
licence photos: an operator checks those outside the app and the role only records that
the check happened. This is the one definition; the app asks the server for it, so the
screen and the rules cannot drift apart.
"""

from dataclasses import dataclass

from app.services.roles import RoleError

NOTICE_VERSION = "draft-1"  # the privacy notice is still a draft pending legal review (MV-11.3)


@dataclass(frozen=True)
class Field:
    key: str
    required: bool = True
    max_length: int = 120
    choices: tuple[str, ...] | None = None


FORMS: dict[str, tuple[Field, ...]] = {
    "paravet": (
        Field("areas_served"),
        Field("registration_no", required=False, max_length=40),
        Field("employer", required=False),
    ),
    "vet": (
        Field("council_reg_no", max_length=40),
        Field("clinic_name"),
        Field("clinic_place"),
        Field("emergency_hours", required=False, max_length=60),
    ),
    "cooperative_staff": (
        Field("cooperative_name"),
        Field("district", max_length=80),
        Field("designation", max_length=60),
    ),
    "insurer": (Field("company"), Field("designation", max_length=60)),
    "supplier": (
        Field("business_name"),
        Field("supplier_type", choices=("feed", "medicine")),
        Field("shop_area"),
        Field("phone", max_length=20),
        Field("licence_no", required=False, max_length=40),
    ),
    "driver": (
        Field("vehicle_type", max_length=40),
        Field("capacity_animals", max_length=3),
        Field("service_area"),
        Field("availability", required=False, max_length=60),
    ),
}

# Named in the role list but not open for requests yet.
RESERVED = ("janai_helper",)


def validate_details(role: str, details: dict[str, str]) -> dict[str, str]:
    if role in RESERVED:
        raise RoleError("RESERVED", "This role is not open yet.")
    fields = FORMS.get(role)
    if fields is None:
        raise RoleError("NOT_REQUESTABLE", "This role cannot be requested.")
    known = {f.key: f for f in fields}
    extra = set(details) - set(known)
    if extra:
        raise RoleError("BAD_DETAILS", f"Unexpected: {', '.join(sorted(extra))}.")
    clean: dict[str, str] = {}
    for f in fields:
        value = str(details.get(f.key, "")).strip()
        if not value:
            if f.required:
                raise RoleError("BAD_DETAILS", f"Missing: {f.key}.")
            continue
        if len(value) > f.max_length:
            raise RoleError("BAD_DETAILS", f"Too long: {f.key}.")
        if f.choices and value not in f.choices:
            raise RoleError("BAD_DETAILS", f"Not a valid choice: {f.key}.")
        clean[f.key] = value
    medicine = clean.get("supplier_type") == "medicine"
    if role == "supplier" and medicine and "licence_no" not in clean:
        raise RoleError("BAD_DETAILS", "A medicine shop needs its licence number.")
    if role == "driver" and not clean["capacity_animals"].isdigit():
        raise RoleError("BAD_DETAILS", "Capacity must be a number.")
    return clean
