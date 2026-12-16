"""Make someone who runs the app an admin. Needs access to the server, on purpose.

    python -m app.services.grant_admin USERNAME [USERNAME ...]
    python -m app.services.grant_admin --remove USERNAME

An admin also gets the operator and cooperative roles, so requests are decided and the
cooperative's counts seen from the same account.
"""

import sys

from sqlalchemy import select

from app.db.session import get_session_factory
from app.models.auth import User
from app.models.role import UserRole
from app.services import roles as roles_service

ROLES = ("admin", "operator", "cooperative_staff")


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)
    remove = "--remove" in args
    names = [a.lower() for a in args if not a.startswith("--")]
    if not names:
        raise SystemExit(__doc__)
    with get_session_factory()() as db:
        for name in names:
            user = db.scalar(select(User).where(User.username == name))
            if user is None:
                print(f"No account called {name}.")
            elif remove:
                rows = db.scalars(select(UserRole).where(
                    UserRole.user_id == user.user_id, UserRole.role.in_(ROLES),
                    UserRole.status == roles_service.ACTIVE))
                for row in rows.all():
                    roles_service.suspend_role(db, row.role_id, actor=user, note="removed")
                print(f"{name} is no longer an admin or operator.")
            else:
                for role in ROLES:
                    roles_service.grant_role(db, user, role, actor=None, source="server")
                print(f"{name} is now an admin.")


if __name__ == "__main__":
    main()
