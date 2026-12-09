"""Action executor registry (BL-6.2).

Maps an action type to the code that carries it out. Every executor here is SIMULATED: it
prepares what would be sent and says so; nothing leaves the system. An action type without
an executor cannot be executed through the agent.
"""

from collections.abc import Callable
from typing import Any

from sqlalchemy.orm import Session

from app.models.agent_run import AgentRun
from app.models.case import Case

Executor = Callable[[Session, AgentRun], dict[str, Any]]


def _case(session: Session, run: AgentRun) -> Case:
    case = session.get(Case, run.case_id)
    if case is None:
        raise LookupError("Case not found.")
    return case


def prepare_case_summary(session: Session, run: AgentRun) -> dict[str, Any]:
    from app.services.case_summary import build_case_summary

    return {"summary": build_case_summary(session, _case(session, run))}


def vet_request_send(session: Session, run: AgentRun) -> dict[str, Any]:
    from app.services.case_summary import build_case_summary

    vets = ((run.context or {}).get("vet_candidates") or {}).get("vets") or []
    return {
        "to": vets[0] if vets else None,
        "message": build_case_summary(session, _case(session, run)),
        "delivery": "SIMULATED: nothing was sent",
    }


def claim_prepare(session: Session, run: AgentRun) -> dict[str, Any]:
    from app.services.claims import create_draft

    claim = create_draft(session, run.case_id)
    return {"claim_id": str(claim.claim_id), "status": claim.status}


def reminder_message(session: Session, run: AgentRun) -> dict[str, Any]:
    vaccs = (run.context or {}).get("vaccinations") or []
    due = [v for v in vaccs if v.get("next_due_on")]
    return {
        "reminders": [f"{v['vaccine_name']} due {v['next_due_on']}" for v in due],
        "delivery": "SIMULATED: no SMS or WhatsApp sent",
    }


EXECUTORS: dict[str, Executor] = {
    "prepare_case_summary": prepare_case_summary,
    "vet_request_send": vet_request_send,
    "vet_dispatch_simulated": vet_request_send,
    "claim_prepare": claim_prepare,
    "reminder_message": reminder_message,
}


def executor_for(action_type: str) -> Executor | None:
    return EXECUTORS.get(action_type)
