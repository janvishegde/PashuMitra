import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import limit_otp_requests, limit_sign_ups, wrong_password_limiter
from app.db.session import get_db
from app.models.auth import User
from app.services import auth as auth_service
from app.services import roles as auth_roles

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def resolve_user(authorization: str | None, db: Session) -> User | None:
    """The signed-in user for an Authorization header, or None. A token that is present but
    invalid is an error, so a broken sign-in is never silently treated as 'not signed in'."""
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Invalid authorization header.")
    user = auth_service.user_for_token(db, token.strip())
    if user is None:
        raise HTTPException(401, "Session expired. Please sign in again.")
    return user


def optional_user(
    authorization: str | None = Header(default=None), db: Session = Depends(get_db)
) -> User | None:
    return resolve_user(authorization, db)


def require_user_if_configured(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> User | None:
    """For write endpoints: a signed-in user is required when REQUIRE_AUTH is on."""
    if user is None and settings.require_auth:
        raise HTTPException(401, "Please sign in.")
    return user


def _platform_role(
    role: str, user: User | None, settings: Settings, db: Session
) -> User | None:
    try:
        return auth_roles.authorize_platform_role(db, user, settings, role)
    except auth_roles.AccessDenied as denied:
        raise HTTPException(denied.status_code, denied.message) from denied


def knowledge_admin(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> User | None:
    """Who may manage and verify knowledge sources (ADR-018, MV-5.7)."""
    return _platform_role("knowledge_admin", user, settings, db)


def operator(
    user: User | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> User | None:
    """Maintenance and vet-response routes: what they record must not come from a household."""
    return _platform_role("operator", user, settings, db)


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
    registered: bool = False


class SessionOut(BaseModel):
    token: str
    provider: str
    user: UserOut


class ProfileIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)
    village: str | None = Field(default=None, max_length=80)
    taluk: str | None = Field(default=None, max_length=80)
    district: str | None = Field(default=None, max_length=80)
    pin_code: str | None = Field(default=None, pattern=r"^[1-9][0-9]{5}$")
    language: Literal["en", "kn", "hi"] | None = None
    animals_count: int | None = Field(default=None, ge=0, le=10000)
    consent: bool = False


class HouseholdIn(BaseModel):
    household_id: uuid.UUID | None = None


class HouseholdOut(BaseModel):
    household_id: uuid.UUID
    role: str


def _raise(exc: auth_service.AuthError) -> HTTPException:
    status = {"OTP_LOCKED": 429, "EXISTS": 409, "NO_PROVIDER": 503, "MOCK_OUTSIDE_DEVELOPMENT": 503}
    return HTTPException(status.get(exc.code, 400), str(exc))


USERNAME = r"^\s*[A-Za-z0-9._+\-]+(@[A-Za-z0-9.\-]+)?\s*$"


class LoginIn(BaseModel):
    username: str = Field(min_length=3, max_length=120, pattern=USERNAME)
    password: str = Field(min_length=1, max_length=128)


class RegisterIn(LoginIn):
    password: str = Field(min_length=8, max_length=128)
    phone: str = Field(min_length=10, max_length=20)


def _signed(signed: auth_service.SignedIn) -> SessionOut:
    return SessionOut(
        token=signed.token, provider=signed.provider,
        user=UserOut.model_validate(signed.user, from_attributes=True),
    )


@router.post("/register", response_model=SessionOut, status_code=201,
             dependencies=[Depends(limit_sign_ups)])
def register(
    body: RegisterIn,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionOut:
    try:
        made = auth_service.register(db, body.username, body.password, body.phone, settings)
        return _signed(made)
    except auth_service.AuthError as exc:
        raise _raise(exc) from exc


@router.post("/login", response_model=SessionOut)
def login(
    body: LoginIn,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SessionOut:
    client = request.client.host if request.client else "unknown"
    key = f"{client}:{body.username.strip().lower()}"
    if wrong_password_limiter.full(key):
        raise HTTPException(429, "Too many wrong passwords. Please wait a few minutes.")
    try:
        return _signed(auth_service.sign_in(db, body.username, body.password, settings))
    except auth_service.AuthError as exc:
        wrong_password_limiter.check(key)
        raise HTTPException(401, str(exc)) from exc


def _otp_enabled(settings: Settings = Depends(get_settings)) -> None:
    if not settings.enable_otp_sign_in:
        raise HTTPException(404, "Sign-in by code is switched off.")


@router.post(
    "/otp/request", response_model=OtpRequestOut,
    dependencies=[Depends(_otp_enabled), Depends(limit_otp_requests)],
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


@router.post(
    "/otp/verify", response_model=SessionOut, dependencies=[Depends(_otp_enabled)]
)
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
    details = body.model_dump(exclude_unset=True, exclude={"display_name", "consent"})
    if details:
        if not body.consent:
            raise HTTPException(400, "Agree to keeping these details before sending them.")
        for key, value in details.items():
            setattr(user, key, value.strip() or None if isinstance(value, str) else value)
        user.details_consent_at = datetime.now(UTC)
    user = db.merge(user)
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
