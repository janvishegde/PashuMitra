"""Username and password for the made-up demo people. The seed refuses to run outside
development, and the password comes from the DEMO_PASSWORD setting."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.passwords import hash_password
from app.models.auth import User


def set_demo_login(session: Session, user: User, username: str) -> int:
    if user.username or session.scalar(select(User).where(User.username == username)):
        return 0
    user.username = username
    user.password_hash = hash_password(get_settings().demo_password)
    return 1
