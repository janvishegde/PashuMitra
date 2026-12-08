"""Document ingestion (BL-5.6): split text into passages and store them with their source.

Ingesting never verifies a source. New sources are ``PENDING_VET_REVIEW`` and are ignored
by retrieval until a human marks them ``VERIFIED``.
"""

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.knowledge import REVIEW_STATUSES, KnowledgeChunk, KnowledgeSource

MAX_CHUNK_CHARS = 900
OVERLAP_SENTENCES = 1


@dataclass(frozen=True)
class SourceMeta:
    title: str
    publisher: str
    url: str | None = None
    licence: str | None = None
    version: str | None = None
    language: str = "en"
    retrieved_on: date | None = None


@dataclass(frozen=True)
class RawChunk:
    section: str | None
    text: str


_SENTENCE_END = re.compile(r"(?<=[.!?।])\s+")


def chunk_text(text: str, max_chars: int = MAX_CHUNK_CHARS) -> list[RawChunk]:
    """Split on blank lines; a short line without a full stop starts a new section heading.

    Long paragraphs are split on sentence boundaries with one sentence of overlap.
    """
    chunks: list[RawChunk] = []
    section: str | None = None
    for block in re.split(r"\n\s*\n", text.strip()):
        block = " ".join(block.split())
        if not block:
            continue
        if len(block) <= 80 and not re.search(r"[.!?।]$", block):
            section = block
            continue
        if len(block) <= max_chars:
            chunks.append(RawChunk(section, block))
            continue
        sentences = _SENTENCE_END.split(block)
        current: list[str] = []
        for sentence in sentences:
            if current and len(" ".join(current + [sentence])) > max_chars:
                chunks.append(RawChunk(section, " ".join(current)))
                current = current[-OVERLAP_SENTENCES:]
            current.append(sentence)
        if current:
            chunks.append(RawChunk(section, " ".join(current)))
    return chunks


def create_source(db: Session, meta: SourceMeta) -> KnowledgeSource:
    source = KnowledgeSource(
        title=meta.title,
        publisher=meta.publisher,
        url=meta.url,
        licence=meta.licence,
        version=meta.version,
        language=meta.language,
        retrieved_on=meta.retrieved_on,
        review_status="PENDING_VET_REVIEW",
    )
    db.add(source)
    db.flush()
    return source


def ingest_document(db: Session, source_id: uuid.UUID, text: str) -> int:
    """Replace the passages of a source with chunks of ``text``; returns the chunk count."""
    if db.get(KnowledgeSource, source_id) is None:
        raise LookupError("source not found")
    db.execute(delete(KnowledgeChunk).where(KnowledgeChunk.source_id == source_id))
    chunks = chunk_text(text)
    for ordinal, chunk in enumerate(chunks):
        db.add(
            KnowledgeChunk(
                source_id=source_id, ordinal=ordinal, section=chunk.section, text=chunk.text
            )
        )
    db.flush()
    return len(chunks)


def set_review_status(
    db: Session, source_id: uuid.UUID, status: str, reviewer: str
) -> KnowledgeSource:
    """Record a human review decision. The reviewer name is required and stored."""
    if status not in REVIEW_STATUSES:
        raise ValueError(f"status must be one of {REVIEW_STATUSES}")
    if not reviewer.strip():
        raise ValueError("reviewer is required")
    source = db.get(KnowledgeSource, source_id)
    if source is None:
        raise LookupError("source not found")
    source.review_status = status
    source.reviewed_by = reviewer.strip()
    source.reviewed_at = datetime.now(UTC)
    db.flush()
    return source


def list_sources(db: Session) -> list[KnowledgeSource]:
    return list(db.scalars(select(KnowledgeSource).order_by(KnowledgeSource.created_at)))
