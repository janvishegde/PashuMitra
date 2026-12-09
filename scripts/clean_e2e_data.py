"""Removes rows created by the full-stack Playwright tests from the DEV database.

Targets only: animals named AUTO-* / E2E-*, users with phones starting 98765, and everything
hanging off them. Run: ./pashumitra/bin/python scripts/clean_e2e_data.py
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from sqlalchemy import delete, or_  # noqa: E402

from app.db.session import get_session_factory  # noqa: E402
from app.models.agent_run import AgentRun  # noqa: E402
from app.models.animal import Animal  # noqa: E402
from app.models.animal_photo import AnimalPhoto  # noqa: E402
from app.models.animal_records import BreedingRecord, VaccinationRecord  # noqa: E402
from app.models.approval import Approval  # noqa: E402
from app.models.auth import AuthSession, HouseholdMember, OtpChallenge, User  # noqa: E402
from app.models.case import Case  # noqa: E402
from app.models.claim import Claim  # noqa: E402
from app.models.consent import Consent  # noqa: E402
from app.models.vet_contact import VetContactAttempt  # noqa: E402

PHONE_PREFIX = "98765"


def main() -> None:
    with get_session_factory()() as db:
        animals = db.query(Animal).filter(
            or_(Animal.name_or_label.like("AUTO-%"), Animal.name_or_label.like("E2E-%"))
        ).all()
        aids = [a.animal_id for a in animals]
        hids = {a.household_id for a in animals}
        users = db.query(User).filter(User.phone.like(f"{PHONE_PREFIX}%")).all()
        uids = [u.user_id for u in users]
        hids |= {m.household_id for m in db.query(HouseholdMember).filter(
            HouseholdMember.user_id.in_(uids))}
        cids = [c.case_id for c in db.query(Case).filter(Case.animal_id.in_(aids))]
        runs = [r.run_id for r in db.query(AgentRun).filter(AgentRun.case_id.in_(cids))]
        claims = [c.claim_id for c in db.query(Claim).filter(Claim.case_id.in_(cids))]
        db.execute(delete(Approval).where(Approval.subject_id.in_([str(i) for i in runs + claims])))
        db.execute(delete(VetContactAttempt).where(VetContactAttempt.run_id.in_(runs)))
        db.execute(delete(AgentRun).where(AgentRun.run_id.in_(runs)))
        db.execute(delete(Claim).where(Claim.claim_id.in_(claims)))
        db.execute(delete(Case).where(Case.case_id.in_(cids)))
        db.execute(delete(AnimalPhoto).where(AnimalPhoto.animal_id.in_(aids)))
        db.execute(delete(VaccinationRecord).where(VaccinationRecord.animal_id.in_(aids)))
        db.execute(delete(BreedingRecord).where(BreedingRecord.animal_id.in_(aids)))
        db.execute(delete(Animal).where(Animal.animal_id.in_(aids)))
        db.execute(delete(Consent).where(Consent.household_id.in_(hids)))
        db.execute(delete(HouseholdMember).where(HouseholdMember.user_id.in_(uids)))
        db.execute(delete(AuthSession).where(AuthSession.user_id.in_(uids)))
        db.execute(delete(OtpChallenge).where(OtpChallenge.phone.like(f"{PHONE_PREFIX}%")))
        db.execute(delete(User).where(User.user_id.in_(uids)))
        db.commit()
        print(f"removed {len(aids)} animals, {len(cids)} cases, {len(users)} users")


if __name__ == "__main__":
    main()
