import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.household import Household


def ensure_household(session: Session, household_id: uuid.UUID) -> None:
    """Call before storing anything that points at a household. A phone makes up its
    household id while offline, so the row is created the first time the server sees it."""
    if session.get(Household, household_id) is not None:
        return
    try:
        with session.begin_nested():
            session.add(Household(household_id=household_id))
    except IntegrityError:
        pass  # another request created it at the same moment
