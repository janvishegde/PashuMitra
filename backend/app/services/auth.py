"""Phone OTP sign-in with a replaceable provider (BL-11.16, ADR-020).

Only ``MockOtpProvider`` exists. It sends nothing. It is labelled MOCK everywhere (the
provider name is stored on the challenge and on the session) and refuses to run in
production. A real SMS provider needs credentials and budget that are not approved yet.
"""

import hashlib
import hmac
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User

PHONE_RE = re.compile(r"^\+?[0-9]{10,13}$")


class AuthError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class OtpProvider(Protocol):
    name: str

    def send(self, phone: str, code: str) -> None: ...


class MockOtpProvider:
    """Sends nothing. The caller shows the code to the developer instead."""

    name = "MOCK"

    def send(self, phone: str, code: str) -> None:
        return None


def build_otp_provider(settings: Settings) -> OtpProvider:
    if settings.otp_provider.lower() == "mock":
        if settings.app_env.lower() == "production":
            raise AuthError("MOCK_IN_PRODUCTION", "The mock OTP provider cannot run in production.")
        return MockOtpProvider()
    raise AuthError("NO_PROVIDER", "No real OTP provider is configured.")


def normalise_phone(raw: str) -> str:
    phone = re.sub(r"[\s-]", "", raw)
    if not PHONE_RE.match(phone):
        raise AuthError("BAD_PHONE", "Enter a valid phone number.")
    return phone


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


@dataclass(frozen=True)
class IssuedOtp:
    provider: str
    expires_in: int
    code: str  # only exposed to callers when the provider is MOCK


def request_otp(
    db: Session, phone_raw: str, provider: OtpProvider, settings: Settings
) -> IssuedOtp:
    phone = normalise_phone(phone_raw)
    code = f"{secrets.randbelow(10**6):06d}"
    db.add(
        OtpChallenge(
            phone=phone,
            code_hash=_hash(f"{phone}:{code}"),
            provider=provider.name,
            expires_at=datetime.now(UTC) + timedelta(seconds=settings.otp_ttl_seconds),
        )
    )
    provider.send(phone, code)
    db.commit()
    return IssuedOtp(provider.name, settings.otp_ttl_seconds, code)


@dataclass(frozen=True)
class SignedIn:
    token: str
    user: User
    provider: str


def verify_otp(db: Session, phone_raw: str, code: str, settings: Settings) -> SignedIn:
    phone = normalise_phone(phone_raw)
    challenge = db.scalars(
        select(OtpChallenge)
        .where(OtpChallenge.phone == phone, OtpChallenge.consumed.is_(False))
        .order_by(OtpChallenge.created_at.desc())
        .limit(1)
    ).first()
    if challenge is None or _aware(challenge.expires_at) < datetime.now(UTC):
        raise AuthError("OTP_EXPIRED", "The code has expired. Ask for a new one.")
    if challenge.attempts >= settings.otp_max_attempts:
        raise AuthError("OTP_LOCKED", "Too many wrong codes. Ask for a new one.")
    challenge.attempts += 1
    if not hmac.compare_digest(challenge.code_hash, _hash(f"{phone}:{code.strip()}")):
        db.commit()
        raise AuthError("OTP_WRONG", "That code is not correct.")
    challenge.consumed = True
    user = db.scalars(select(User).where(User.phone == phone)).first()
    if user is None:
        user = User(phone=phone)
        db.add(user)
        db.flush()
    token = secrets.token_urlsafe(32)
    db.add(
        AuthSession(
            token_hash=_hash(token),
            user_id=user.user_id,
            provider=challenge.provider,
            expires_at=datetime.now(UTC) + timedelta(seconds=settings.session_ttl_seconds),
        )
    )
    db.commit()
    return SignedIn(token, user, challenge.provider)


def user_for_token(db: Session, token: str) -> User | None:
    session = db.get(AuthSession, _hash(token))
    if session is None or _aware(session.expires_at) < datetime.now(UTC):
        return None
    return db.get(User, session.user_id)


def sign_out(db: Session, token: str) -> None:
    session = db.get(AuthSession, _hash(token))
    if session is not None:
        db.delete(session)
        db.commit()


def create_household(db: Session, owner: User, household_id: uuid.UUID | None = None) -> uuid.UUID:
    """The creating user becomes the household's single owner (ADR-019)."""
    hid = household_id or uuid.uuid4()
    if db.scalars(select(HouseholdMember).where(HouseholdMember.household_id == hid)).first():
        raise AuthError("EXISTS", "This household already has members.")
    db.add(HouseholdMember(household_id=hid, user_id=owner.user_id, role="owner"))
    db.commit()
    return hid


def role_in_household(db: Session, user: User, household_id: uuid.UUID) -> str | None:
    member = db.scalars(
        select(HouseholdMember).where(
            HouseholdMember.household_id == household_id, HouseholdMember.user_id == user.user_id
        )
    ).first()
    return member.role if member else None
