"""Case memory for the UNDERSTAND step (BL-6.4).

Gathers what the agent should know before planning: the animal, earlier cases and agent runs
for the same animal, and its vaccination and breeding records. Facts only, as recorded; the
agent never turns them into a diagnosis.
"""

from typing import Any

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.animal_records import BreedingRecord, VaccinationRecord
from app.models.case import Case

MAX_ITEMS = 3


def _has_table(session: Session, name: str) -> bool:
    bind = session.get_bind()
    return inspect(bind).has_table(name)


def gather_case_context(session: Session, case: Case) -> dict[str, Any]:
    animal = session.get(Animal, case.animal_id)
    ctx: dict[str, Any] = {
        "animal": {
            "species": animal.species if animal else None,
            "name_or_label": animal.name_or_label if animal else None,
            "gov_tag_id": animal.gov_tag_id if animal else None,
        },
        "prior_cases": [],
        "prior_runs": [],
        "vaccinations": [],
        "breeding": [],
        "note": "Recorded facts only. Not a diagnosis.",
    }
    prior_cases = session.scalars(
        select(Case)
        .where(Case.animal_id == case.animal_id, Case.case_id != case.case_id)
        .order_by(Case.created_at.desc())
        .limit(MAX_ITEMS)
    ).all()
    ctx["prior_cases"] = [
        {
            "case_id": str(c.case_id),
            "status": c.status,
            "observations": c.farmer_observations[:160],
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in prior_cases
    ]
    prior_runs = session.scalars(
        select(AgentRun)
        .where(AgentRun.animal_id == case.animal_id)
        .order_by(AgentRun.created_at.desc())
        .limit(MAX_ITEMS)
    ).all()
    ctx["prior_runs"] = [
        {
            "run_id": str(r.run_id),
            "state": r.current_state,
            "vet_response": r.external_response_status,
        }
        for r in prior_runs
    ]
    if _has_table(session, VaccinationRecord.__tablename__):
        vaccs = session.scalars(
            select(VaccinationRecord)
            .where(VaccinationRecord.animal_id == case.animal_id)
            .order_by(VaccinationRecord.given_on.desc())
            .limit(MAX_ITEMS)
        ).all()
        ctx["vaccinations"] = [
            {
                "vaccine_name": v.vaccine_name,
                "given_on": v.given_on.isoformat(),
                "next_due_on": v.next_due_on.isoformat() if v.next_due_on else None,
            }
            for v in vaccs
        ]
    if _has_table(session, BreedingRecord.__tablename__):
        breeds = session.scalars(
            select(BreedingRecord)
            .where(BreedingRecord.animal_id == case.animal_id)
            .order_by(BreedingRecord.event_on.desc())
            .limit(MAX_ITEMS)
        ).all()
        ctx["breeding"] = [
            {"event_type": b.event_type, "event_on": b.event_on.isoformat()} for b in breeds
        ]
    return ctx
