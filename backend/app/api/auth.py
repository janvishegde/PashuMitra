import uuid

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import limit_otp_requests
from app.db.session import get_db
from app.models.auth import User
from app.services import auth as auth_service

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def optional_user(
    authorization: str | None = Header(default=None), db: Session = Depends(get_db)
) -> User | None:
    """The signed-in user, or None. A token that is present but invalid is an error, so a
    broken sign-in is never silently treated as 'not signed in'."""
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Invalid authorization header.")
    user = auth_service.user_for_token(db, token.strip())
    if user is None:
        raise HTTPException(401, "Session expired. Please sign in again.")
    return user


def require_user_if_configured(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """For write endpoints: a signed-in user is required when REQUIRE_AUTH is on."""
    if user is None and settings.require_auth:
        raise HTTPException(401, "Please sign in.")
    return user


def knowledge_admin(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """Who may manage and verify knowledge sources (ADR-018, MV-5.7)."""
    admins = {p.strip() for p in settings.knowledge_admin_phones.split(",") if p.strip()}
    if not admins:
        if settings.require_auth:
            raise HTTPException(403, "No knowledge administrators are configured.")
        return user  # development: open
    if user is None:
        raise HTTPException(401, "Please sign in.")
    if user.phone not in admins:
        raise HTTPException(403, "Only a knowledge administrator can do this.")
    return user


def operator(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """Maintenance and vet-response routes: what they record must not come from a household.
    Phone allow-list (OPERATOR_PHONES); open only in development with REQUIRE_AUTH off."""
    allowed = {p.strip() for p in settings.operator_phones.split(",") if p.strip()}
    if not allowed:
        if settings.require_auth:
            raise HTTPException(403, "No operators are configured.")
        return user
    if user is None:
        raise HTTPException(401, "Please sign in.")
    if user.phone not in allowed:
        raise HTTPException(403, "Only an operator can do this.")
    return user


def require_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, "Please sign in.")
    return user


class OtpRequestIn(BaseModel):
    phone: str = Field(min_length=10, max_length=20)


class OtpRequestOut(BaseModel):
    provider: str
    expires_in: int
    # Only set by the MOCK provider, for development. A real provider never returns it.
    mock_code: str | None = None
    notice: str


class OtpVerifyIn(OtpRequestIn):
    code: str = Field(min_length=4, max_length=8)


class UserOut(BaseModel):
    user_id: uuid.UUID
    phone: str
    display_name: str | None


class SessionOut(BaseModel):
    token: str
    provider: str
    user: UserOut


class ProfileIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)


class HouseholdIn(BaseModel):
    household_id: uuid.UUID | None = None


class HouseholdOut(BaseModel):
    household_id: uuid.UUID
    role: str


def _raise(exc: auth_service.AuthError) -> HTTPException:
    status = {"OTP_LOCKED": 429, "EXISTS": 409, "NO_PROVIDER": 503, "MOCK_OUTSIDE_DEVELOPMENT": 503}
    return HTTPException(status.get(exc.code, 400), str(exc))


@router.post(
    "/otp/request", response_model=OtpRequestOut, dependencies=[Depends(limit_otp_requests)]
)
def request_code(
    body: OtpRequestIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> OtpRequestOut:
    try:
        provider = auth_service.build_otp_provider(settings)
        issued = auth_service.request_otp(db, body.phone, provider, settings)
    except auth_service.AuthError as exc:
        raise _raise(exc) from exc
    is_mock = issued.provider == "MOCK"
    return OtpRequestOut(
        provider=issued.provider,
        expires_in=issued.expires_in,
        mock_code=issued.code if is_mock else None,
        notice="MOCK sign-in: no SMS was sent." if is_mock else "A code was sent by SMS.",
    )


@router.post("/otp/verify", response_model=SessionOut)
def verify_code(
    body: OtpVerifyIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionOut:
    try:
        signed = auth_service.verify_otp(db, body.phone, body.code, settings)
    except auth_service.AuthError as exc:
        raise _raise(exc) from exc
    return SessionOut(
        token=signed.token, provider=signed.provider, user=UserOut.model_validate(
            signed.user, from_attributes=True)
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(require_user)) -> UserOut:
    return UserOut.model_validate(user, from_attributes=True)


@router.post("/profile", response_model=UserOut)
def set_profile(
    body: ProfileIn, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> UserOut:
    user.display_name = body.display_name.strip()
    db.merge(user)
    db.commit()
    return UserOut.model_validate(user, from_attributes=True)


@router.post("/households", response_model=HouseholdOut, status_code=201)
def create_household(
    body: HouseholdIn, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> HouseholdOut:
    """Make the signed-in user the owner of a household. Anyone can claim a household that has
    no members yet: there is no pairing or invitation flow (undecided, MV-8.1)."""
    try:
        hid = auth_service.create_household(db, user, body.household_id)
    except auth_service.AuthError as exc:
        raise _raise(exc) from exc
    return HouseholdOut(household_id=hid, role="owner")


@router.get("/households", response_model=list[HouseholdOut])
def my_households(user: User = Depends(require_user), db: Session = Depends(get_db)) -> list:
    """Households the signed-in user belongs to, so a new phone knows what to download."""
    from sqlalchemy import select

    from app.models.auth import HouseholdMember

    rows = db.scalars(select(HouseholdMember).where(HouseholdMember.user_id == user.user_id))
    return [HouseholdOut(household_id=m.household_id, role=m.role) for m in rows]
