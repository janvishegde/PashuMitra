import uuid
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import require_user
from app.db.session import get_db
from app.models.agent_run import AgentRun
from app.models.auth import User
from app.models.case import Case
from app.models.role import VetNote
from app.models.vet import Vet
from app.models.vet_contact import VetContactAttempt
from app.services import auth as auth_service
from app.services.approvals import household_of_case
from app.services.case_summary import build_case_summary

router = APIRouter(prefix="/api/v1", tags=["vet"])


class InboxItem(BaseModel):
    run_id: uuid.UUID
    case_id: uuid.UUID
    attempt_number: int
    outcome: str
    started_at: datetime
    simulated: bool
    summary: dict[str, Any]


class NoteIn(BaseModel):
    kind: Literal["diagnosis", "treatment", "follow_up"]
    text: str = Field(min_length=1, max_length=1000)


class NoteOut(BaseModel):
    note_id: uuid.UUID
    kind: str
    text: str
    created_at: datetime
    recorded_by: str


def _my_vet_ids(db: Session, user: User) -> list[uuid.UUID]:
    return list(db.scalars(select(Vet.vet_id).where(Vet.user_id == user.user_id)).all())


def _was_asked(db: Session, user: User, case_id: uuid.UUID) -> bool:
    vet_ids = _my_vet_ids(db, user)
    if not vet_ids:
        return False
    return db.scalars(
        select(VetContactAttempt.attempt_id)
        .join(AgentRun, AgentRun.run_id == VetContactAttempt.run_id)
        .where(AgentRun.case_id == case_id, VetContactAttempt.vet_id.in_(vet_ids))
        .limit(1)
    ).first() is not None


@router.get("/vet/inbox", response_model=list[InboxItem])
def inbox(user: User = Depends(require_user), db: Session = Depends(get_db)) -> list[InboxItem]:
    """Cases that were sent to this vet, with the summary the family's request carried. The
    location is never included here; it goes only with the family's consent."""
    vet_ids = _my_vet_ids(db, user)
    if not vet_ids:
        return []
    rows = db.execute(
        select(VetContactAttempt, AgentRun)
        .join(AgentRun, AgentRun.run_id == VetContactAttempt.run_id)
        .where(VetContactAttempt.vet_id.in_(vet_ids))
        .order_by(VetContactAttempt.started_at.desc())
        .limit(100)
    ).all()
    out: list[InboxItem] = []
    for attempt, run in rows:
        case = db.get(Case, run.case_id)
        if case is None:
            continue
        out.append(
            InboxItem(
                run_id=run.run_id, case_id=run.case_id, attempt_number=attempt.attempt_number,
                outcome=attempt.outcome, started_at=attempt.started_at,
                simulated=attempt.is_simulated, summary=build_case_summary(db, case),
            )
        )
    return out


@router.post("/cases/{case_id}/vet-notes", response_model=NoteOut, status_code=201)
def write_note(
    case_id: uuid.UUID,
    body: NoteIn,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> NoteOut:
    """Only a vet the case was sent to can record a diagnosis or treatment. The app never
    writes one itself."""
    if not _was_asked(db, user, case_id):
        raise HTTPException(403, "This case was not sent to you.")
    note = VetNote(
        case_id=case_id, vet_user_id=user.user_id, kind=body.kind, text=body.text.strip()
    )
    db.add(note)
    db.commit()
    return _note_out(db, note)


@router.get("/cases/{case_id}/vet-notes", response_model=list[NoteOut])
def read_notes(
    case_id: uuid.UUID, user: User = Depends(require_user), db: Session = Depends(get_db)
) -> list[NoteOut]:
    """The household that owns the case, and the vet it was sent to."""
    household = household_of_case(db, case_id)
    allowed = _was_asked(db, user, case_id) or (
        household is not None and auth_service.role_in_household(db, user, household) is not None
    )
    if not allowed:
        raise HTTPException(403, "You cannot see notes on this case.")
    notes = db.scalars(
        select(VetNote).where(VetNote.case_id == case_id).order_by(VetNote.created_at)
    ).all()
    return [_note_out(db, n) for n in notes]


def _note_out(db: Session, note: VetNote) -> NoteOut:
    name = db.scalars(select(Vet.name).where(Vet.user_id == note.vet_user_id)).first()
    return NoteOut(
        note_id=note.note_id, kind=note.kind, text=note.text, created_at=note.created_at,
        recorded_by=f"Recorded by the vet{': ' + name if name else ''}",
    )
