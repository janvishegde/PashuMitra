"""What has happened to one case, as short codes the app words in the farmer's language.

Built only from records the server already keeps: the case, its agent runs, the family's
decisions and the vet contact attempts. Nothing is inferred: a step appears only if it was
recorded, and every vet contact is marked simulated.
"""

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.orchestrator import AGENT_SUBJECT
from app.agents.vet_candidates import vet_names
from app.models.agent_run import AgentRun
from app.models.animal import Animal
from app.models.approval import Approval
from app.models.case import Case
from app.models.role import VetNote
from app.models.transport import TransportOffer, TransportRequest
from app.models.vet_contact import VetContactAttempt

CLOSED_STATUSES = ("closed", "resolved")
VET_SEND_ACTIONS = ("vet_request_send", "vet_dispatch_simulated")
_ATTEMPT_RESULT = {"vet_declined": "vet_declined", "no_response": "no_reply"}


def _iso(value: datetime) -> str:
    # SQLite drops the timezone; everything stored is UTC.
    return (value if value.tzinfo else value.replace(tzinfo=UTC)).isoformat()


def _event(at: str, kind: str, **extra: Any) -> dict[str, Any]:
    return {
        "at": at,
        "kind": kind,
        "vet_name": extra.get("vet_name"),
        "by": extra.get("by"),
        "verified": extra.get("verified"),
        "simulated": bool(extra.get("simulated", False)),
        "text": extra.get("text"),
    }


def _run_events(session: Session, run: AgentRun) -> list[dict[str, Any]]:
    planned = run.planned_action or {}
    chosen = planned.get("vet_name")
    attempts = list(
        session.scalars(
            select(VetContactAttempt)
            .where(VetContactAttempt.run_id == run.run_id)
            .order_by(VetContactAttempt.attempt_number)
        )
    )
    names = vet_names(session, [a.vet_id for a in attempts if a.vet_id])
    decisions = {
        d.approved: d
        for d in session.scalars(
            select(Approval)
            .where(Approval.subject_type == AGENT_SUBJECT, Approval.subject_id == str(run.run_id))
            .order_by(Approval.decided_at)
        )
    }
    out: list[dict[str, Any]] = []
    asked = 0  # how many vets have been asked so far

    def vet_of(number: int) -> str | None:
        if 0 < number <= len(attempts):
            vet_id = attempts[number - 1].vet_id
            return names.get(vet_id) if vet_id else None
        return None

    def add_result(number: int, at: str) -> None:
        if 0 < number <= len(attempts):
            kind = _ATTEMPT_RESULT.get(attempts[number - 1].outcome)
            if kind:
                out.append(_event(at, kind, vet_name=vet_of(number), simulated=True))

    for entry in run.action_history or []:
        name, at = entry.get("event"), str(entry.get("timestamp"))
        if name == "run_started":
            out.append(_event(at, "requested", vet_name=chosen))
        elif name == "approval_gate_triggered":
            out.append(_event(at, "approval_pending", vet_name=chosen))
        elif name in ("approval_granted", "approval_rejected"):
            approved = name == "approval_granted"
            decision = decisions.get(approved)
            out.append(
                _event(
                    at,
                    "approved" if approved else "rejected",
                    by=decision.approver_label if decision else None,
                    verified=decision.approver_verified if decision else None,
                )
            )
        elif name in ("urgent_warning_signs_detected", "vet_contacted_simulated"):
            asked += 1
            out.append(_event(at, "vet_asked", vet_name=vet_of(asked), simulated=True))
        elif name == "outcome_verified" and planned.get("action_type") in VET_SEND_ACTIONS:
            out.append(_event(at, "sent_simulated", vet_name=chosen, simulated=True))
        elif name == "vet_response_received":
            out.append(_event(at, "vet_accepted", vet_name=vet_of(asked), simulated=True))
        elif name == "next_vet_selected":
            add_result(asked, at)
        elif name == "vet_attempts_exhausted":
            add_result(asked, at)
            out.append(_event(at, "call_yourself"))
        elif name == "retry_scheduled":
            out.append(_event(at, "retrying", simulated=True))
        elif name in ("retry_limit_reached", "permanent_action_failure"):
            out.append(_event(at, "failed"))
        elif name == "case_closed":
            out.append(_event(at, "stopped"))
    return out


def _state(case: Case, run: AgentRun | None) -> str:
    if case.status in CLOSED_STATUSES:
        return "closed"
    if run is None:
        return "none"
    if run.current_state == "WAITING_FOR_APPROVAL":
        return "approval_pending"
    if run.current_state == "ACT":
        return "approved_not_sent"
    if run.current_state == "COMPLETED":
        accepted = run.external_response_status == "vet_accepted"
        return "vet_accepted" if accepted else "sent_simulated"
    if run.current_state == "FAILED":
        return "rejected" if run.approval_status == "rejected" else "failed"
    if run.current_state == "ESCALATED":
        return "call_yourself"
    return "awaiting_vet" if run.external_response_status == "awaiting_vet" else "in_progress"


def _note_events(session: Session, case: Case) -> list[dict[str, Any]]:
    """What a vet wrote, in the vet's own words. The app never adds to it."""
    notes = session.scalars(select(VetNote).where(VetNote.case_id == case.case_id))
    return [_event(_iso(n.created_at), "vet_note", text=n.text) for n in notes]


def _trip_events(session: Session, case: Case) -> list[dict[str, Any]]:
    """Vehicles the household asked for while this case was open. Drivers are SIMULATED."""
    animal = session.get(Animal, case.animal_id)
    if animal is None:
        return []
    query = select(TransportRequest).where(
        TransportRequest.household_id == animal.household_id,
        TransportRequest.created_at >= case.created_at,
    )
    if case.status in CLOSED_STATUSES:
        query = query.where(TransportRequest.created_at <= case.updated_at)
    out: list[dict[str, Any]] = []
    for trip in session.scalars(query):
        out.append(_event(_iso(trip.created_at), "trip_asked", simulated=True))
        accepted = session.scalars(
            select(TransportOffer.responded_at).where(
                TransportOffer.request_id == trip.request_id, TransportOffer.status == "accepted"
            )
        ).first()
        if accepted:
            out.append(_event(_iso(accepted), "trip_accepted", simulated=True))
        if trip.status in ("on_the_way", "picked_up", "delivered", "cancelled"):
            out.append(_event(_iso(trip.updated_at), f"trip_{trip.status}", simulated=True))
    return out


def build_case_timeline(session: Session, case: Case) -> dict[str, Any]:
    runs = list(
        session.scalars(
            select(AgentRun).where(AgentRun.case_id == case.case_id).order_by(AgentRun.created_at)
        )
    )
    events = [_event(_iso(case.created_at), "recorded")]
    for run in runs:
        events.extend(_run_events(session, run))
    events.extend(_note_events(session, case))
    events.extend(_trip_events(session, case))
    events.sort(key=lambda e: datetime.fromisoformat(e["at"]))
    if case.status in CLOSED_STATUSES:
        events.append(_event(_iso(case.updated_at), "closed"))
    latest = runs[-1] if runs else None
    action_id = (latest.planned_action or {}).get("action_id") if latest else None
    run_id: UUID | None = latest.run_id if latest else None
    return {
        "case_id": str(case.case_id),
        "state": _state(case, latest),
        "run_id": str(run_id) if run_id else None,
        "action_id": action_id,
        "events": events,
    }
