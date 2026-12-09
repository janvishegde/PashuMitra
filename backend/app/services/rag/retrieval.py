"""Passage retrieval (BL-5.6/5.7): BM25 lexical ranking over VERIFIED sources only.

This is a lexical baseline, not semantic search: it needs exact word overlap. Kannada
works only if sources are Kannada text; there is no cross-language matching. An embedding
retriever can replace ``retrieve`` behind the same return type once a provider is chosen.
"""

import math
import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.knowledge import KnowledgeChunk, KnowledgeSource

_TOKEN = re.compile(r"[\wऀ-ॿಀ-೿]+", re.UNICODE)
_STOP = frozenset(
    "a an the and or of to in is are was were be it this that for on with my me i do does "
    "what how when why can should my your at as by from if".split()
)
K1 = 1.5
B = 0.75
MIN_SCORE = 0.5


@dataclass(frozen=True)
class Passage:
    chunk_id: str
    source_id: str
    source_title: str
    publisher: str
    url: str | None
    version: str | None
    section: str | None
    text: str
    score: float


def _stem(token: str) -> str:
    """Kannada and Hindi attach endings to words (ಹಸುವಿಗೆ, गायों), so match on a 4-letter prefix."""
    return token[:4] if len(token) > 5 and re.search(r"[ऀ-ॿಀ-೿]", token) else token


def tokenize(text: str) -> list[str]:
    return [
        _stem(t) for t in _TOKEN.findall(text.lower()) if t not in _STOP and len(t) > 1
    ]


def retrieve(
    db: Session, question: str, *, top_k: int = 4, include_unverified: bool = False
) -> list[Passage]:
    """Return the best passages, or an empty list when nothing relevant is verified."""
    query = set(tokenize(question))
    if not query:
        return []
    stmt = select(KnowledgeChunk, KnowledgeSource).join(
        KnowledgeSource, KnowledgeSource.source_id == KnowledgeChunk.source_id
    )
    if not include_unverified:
        stmt = stmt.where(KnowledgeSource.review_status == "VERIFIED")
    rows = db.execute(stmt).all()
    if not rows:
        return []
    docs = [tokenize(chunk.text) for chunk, _ in rows]
    n = len(docs)
    avg_len = sum(len(d) for d in docs) / n or 1.0
    df: dict[str, int] = {}
    for d in docs:
        for term in set(d) & query:
            df[term] = df.get(term, 0) + 1
    scored: list[Passage] = []
    for (chunk, source), tokens in zip(rows, docs, strict=True):
        tf: dict[str, int] = {}
        for t in tokens:
            if t in query:
                tf[t] = tf.get(t, 0) + 1
        score = 0.0
        for term, freq in tf.items():
            idf = math.log(1 + (n - df[term] + 0.5) / (df[term] + 0.5))
            score += idf * freq * (K1 + 1) / (freq + K1 * (1 - B + B * len(tokens) / avg_len))
        if score >= MIN_SCORE:
            scored.append(
                Passage(
                    chunk_id=str(chunk.chunk_id),
                    source_id=str(source.source_id),
                    source_title=source.title,
                    publisher=source.publisher,
                    url=source.url,
                    version=source.version,
                    section=chunk.section,
                    text=chunk.text,
                    score=round(score, 4),
                )
            )
    scored.sort(key=lambda p: p.score, reverse=True)
    return scored[:top_k]
