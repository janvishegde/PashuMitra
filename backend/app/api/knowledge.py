import uuid
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.api.auth import knowledge_admin, require_user_if_configured
from app.core.config import get_settings
from app.db.session import get_db
from app.services.rag import ingest
from app.services.rag.answer import answer_question
from app.services.rag.llm import LlmProvider, build_provider

router = APIRouter(prefix="/api/v1", tags=["knowledge"])


def get_llm_provider() -> LlmProvider:
    return build_provider(get_settings())


class SourceIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    publisher: str = Field(min_length=1, max_length=200)
    url: str | None = Field(default=None, max_length=600)
    licence: str | None = Field(default=None, max_length=200)
    version: str | None = Field(default=None, max_length=80)
    language: str = Field(default="en", max_length=8)
    retrieved_on: date | None = None


class SourceOut(SourceIn):
    model_config = ConfigDict(from_attributes=True)
    source_id: uuid.UUID
    review_status: str
    reviewed_by: str | None
    reviewed_at: datetime | None


class DocumentIn(BaseModel):
    text: str = Field(min_length=20, max_length=500_000)


class ReviewIn(BaseModel):
    status: Literal["PENDING_VET_REVIEW", "VERIFIED", "REJECTED"]
    reviewer: str = Field(min_length=1, max_length=120)


class QuestionIn(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


class CitationOut(BaseModel):
    marker: int
    source_id: str
    chunk_id: str
    source_title: str
    publisher: str
    url: str | None
    version: str | None
    section: str | None


class AnswerOut(BaseModel):
    mode: Literal["model", "extractive", "refused", "no_source"]
    answer: str
    uncertainty: str
    citations: list[CitationOut]
    refusal_category: str | None
    provider: str
    note: str | None


@router.post(
    "/knowledge/sources",
    response_model=SourceOut,
    status_code=201,
    dependencies=[Depends(knowledge_admin)],
)
def create_source(body: SourceIn, db: Session = Depends(get_db)) -> SourceOut:
    """Register a source. It starts PENDING_VET_REVIEW and is not used for answers."""
    source = ingest.create_source(db, ingest.SourceMeta(**body.model_dump()))
    db.commit()
    return SourceOut.model_validate(source)


@router.get(
    "/knowledge/sources",
    response_model=list[SourceOut],
    dependencies=[Depends(knowledge_admin)],
)
def list_sources(db: Session = Depends(get_db)) -> list[SourceOut]:
    return [SourceOut.model_validate(s) for s in ingest.list_sources(db)]


@router.post("/knowledge/sources/{source_id}/document", dependencies=[Depends(knowledge_admin)])
def upload_document(
    source_id: uuid.UUID, body: DocumentIn, db: Session = Depends(get_db)
) -> dict[str, int]:
    try:
        count = ingest.ingest_document(db, source_id, body.text)
    except LookupError as exc:
        raise HTTPException(404, "Source not found.") from exc
    db.commit()
    return {"chunks": count}


@router.post(
    "/knowledge/sources/{source_id}/review",
    response_model=SourceOut,
    dependencies=[Depends(knowledge_admin)],
)
def review_source(
    source_id: uuid.UUID, body: ReviewIn, db: Session = Depends(get_db)
) -> SourceOut:
    """Record a human review decision. There is no login yet, so the reviewer is a name only."""
    try:
        source = ingest.set_review_status(db, source_id, body.status, body.reviewer)
    except LookupError as exc:
        raise HTTPException(404, "Source not found.") from exc
    db.commit()
    return SourceOut.model_validate(source)


@router.post(
    "/rag/answer", response_model=AnswerOut, dependencies=[Depends(require_user_if_configured)]
)
def rag_answer(
    body: QuestionIn,
    db: Session = Depends(get_db),
    provider: LlmProvider = Depends(get_llm_provider),
) -> AnswerOut:
    result = answer_question(db, body.question, provider)
    return AnswerOut.model_validate(result, from_attributes=True)
