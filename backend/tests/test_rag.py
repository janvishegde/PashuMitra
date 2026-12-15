"""RAG tests. The passages below are TEST FIXTURES, not veterinary guidance."""

from collections.abc import Generator
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.api.knowledge import get_llm_provider
from app.db.session import get_db
from app.main import create_app
from app.models.knowledge import KnowledgeChunk, KnowledgeSource
from app.models.role import RoleAudit, UserRole
from app.services.rag.answer import answer_question
from app.services.rag.ingest import SourceMeta, chunk_text, create_source, ingest_document
from app.services.rag.llm import (
    MockProvider,
    NullProvider,
    OpenAICompatibleProvider,
    ProviderError,
    build_provider,
)
from app.services.rag.retrieval import retrieve

DOC = """Test Section Alpha

Fixture sentence about water: the test herd has a trough that is refilled every morning.
Fixture sentence about shade: the test shed has a roof over the feeding area.

Test Section Beta

Fixture sentence about sweeping: the test floor is swept after milking."""


@pytest.fixture()
def factory(tmp_path: Path) -> Generator[sessionmaker[Session], None, None]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'rag.db'}", connect_args={"check_same_thread": False}
    )
    KnowledgeSource.__table__.create(bind=engine)
    KnowledgeChunk.__table__.create(bind=engine)
    UserRole.__table__.create(bind=engine)
    RoleAudit.__table__.create(bind=engine)
    yield sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    engine.dispose()


def _source(db: Session, verified: bool, text: str = DOC) -> KnowledgeSource:
    src = create_source(
        db,
        SourceMeta(
            title="Fixture Manual",
            publisher="Test Publisher",
            url="https://example.test/m",
            version="v1",
        ),
    )
    ingest_document(db, src.source_id, text)
    if verified:
        src.review_status = "VERIFIED"
    db.commit()
    return src


def test_chunking_keeps_sections_and_splits_long_paragraphs():
    chunks = chunk_text(DOC)
    assert [c.section for c in chunks] == ["Test Section Alpha", "Test Section Beta"]
    long = " ".join(f"Sentence number {i} is here." for i in range(200))
    parts = chunk_text(long, max_chars=300)
    assert len(parts) > 5 and all(len(p.text) <= 400 for p in parts)


def test_new_sources_are_pending_and_never_retrieved(factory):
    with factory() as db:
        src = _source(db, verified=False)
        assert src.review_status == "PENDING_VET_REVIEW"
        assert retrieve(db, "water trough morning") == []
        assert retrieve(db, "water trough morning", include_unverified=True)


def test_retrieval_ranks_relevant_passage_with_provenance(factory):
    with factory() as db:
        _source(db, verified=True)
        hits = retrieve(db, "when is the water trough refilled")
        assert hits[0].text.startswith("Fixture sentence about water")
        assert hits[0].source_title == "Fixture Manual" and hits[0].version == "v1"
        assert retrieve(db, "xylophone quantum") == []


def test_unsafe_question_refused_before_retrieval_or_model(factory):
    with factory() as db:
        _source(db, verified=True)
        provider = MockProvider("should not be called [1]")
        out = answer_question(db, "What dose of ivermectin should I give?", provider)
        assert out.mode == "refused" and out.refusal_category == "dosage"
        assert provider.calls == []


def test_no_verified_source_means_no_guess(factory):
    with factory() as db:
        _source(db, verified=False)
        provider = MockProvider("made up [1]")
        out = answer_question(db, "when is the water trough refilled", provider)
        assert out.mode == "no_source" and out.citations == [] and provider.calls == []


def test_extractive_answer_when_no_model(factory):
    with factory() as db:
        _source(db, verified=True)
        out = answer_question(db, "when is the water trough refilled", NullProvider())
        assert out.mode == "extractive" and "[1]" in out.answer
        assert out.citations[0].source_title == "Fixture Manual"
        assert "not a diagnosis" in out.uncertainty


def test_model_answer_with_valid_citation_is_used(factory):
    with factory() as db:
        _source(db, verified=True)
        provider = MockProvider("The trough is refilled each morning [1].")
        out = answer_question(db, "when is the water trough refilled", provider)
        assert out.mode == "model" and out.citations[0].marker == 1
        assert "Passages:" in provider.calls[0][1]


@pytest.mark.parametrize(
    "bad",
    [
        "The trough is refilled each morning.",  # no citation
        "Refilled each morning [7].",  # citation out of range
        "Give 5 ml of it [1].",  # dosage in the answer
    ],
)
def test_bad_model_output_falls_back_to_source_text(factory, bad):
    with factory() as db:
        _source(db, verified=True)
        out = answer_question(db, "when is the water trough refilled", MockProvider(bad))
        assert out.mode == "extractive" and out.note


def test_openai_compatible_provider_with_mock_transport():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers.get("authorization")
        seen["url"] = str(request.url)
        return httpx.Response(200, json={"choices": [{"message": {"content": " hi [1] "}}]})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    p = OpenAICompatibleProvider("https://llm.test/v1/", "k", "m", client=client)
    assert p.generate("s", "u") == "hi [1]"
    assert seen == {"auth": "Bearer k", "url": "https://llm.test/v1/chat/completions"}


def test_provider_errors_do_not_leak_key_or_body():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="secret-body")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    p = OpenAICompatibleProvider("https://llm.test", "KEY123", "m", client=client)
    with pytest.raises(ProviderError) as exc:
        p.generate("s", "u")
    assert "KEY123" not in str(exc.value) and "secret-body" not in str(exc.value)


def test_unconfigured_provider_is_null():
    from app.core.config import Settings

    assert build_provider(Settings(llm_provider="none")).name == "none"
    assert build_provider(Settings(llm_provider="openai_compatible")).name == "none"
    assert build_provider(Settings(llm_provider="mock")).name == "mock"


@pytest.fixture()
def api(factory):
    app = create_app()

    def override() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    app.dependency_overrides[get_llm_provider] = lambda: NullProvider()
    return TestClient(app)


def test_api_flow_register_review_answer(api):
    res = api.post(
        "/api/v1/knowledge/sources", json={"title": "Fixture Manual", "publisher": "Test Publisher"}
    )
    assert res.status_code == 201 and res.json()["review_status"] == "PENDING_VET_REVIEW"
    sid = res.json()["source_id"]
    assert api.post(f"/api/v1/knowledge/sources/{sid}/document", json={"text": DOC}).json() == {
        "chunks": 2
    }
    q = {"question": "when is the water trough refilled"}
    assert api.post("/api/v1/rag/answer", json=q).json()["mode"] == "no_source"
    review = api.post(
        f"/api/v1/knowledge/sources/{sid}/review",
        json={"status": "VERIFIED", "reviewer": "Dr Test"},
    )
    assert review.json()["reviewed_by"] == "Dr Test"
    out = api.post("/api/v1/rag/answer", json=q).json()
    assert out["mode"] == "extractive" and out["citations"][0]["publisher"] == "Test Publisher"
    assert (
        api.post("/api/v1/rag/answer", json={"question": "diagnose my cow"}).json()["mode"]
        == "refused"
    )


def test_api_review_requires_reviewer_and_known_source(api):
    assert (
        api.post(
            "/api/v1/knowledge/sources/00000000-0000-0000-0000-000000000000/review",
            json={"status": "VERIFIED", "reviewer": "x"},
        ).status_code
        == 404
    )
    assert (
        api.post(
            "/api/v1/knowledge/sources/00000000-0000-0000-0000-000000000000/review",
            json={"status": "VERIFIED", "reviewer": ""},
        ).status_code
        == 422
    )


def test_sample_knowledge_answers_in_the_language_asked(factory) -> None:
    from app.services.seed_knowledge import seed_knowledge

    with factory() as db:
        assert seed_knowledge(db) == 3
        assert seed_knowledge(db) == 0  # idempotent
        for question, marker in [
            ("my cow has fever and is not eating", "veterinarian"),
            ("ನನ್ನ ಹಸು ಹಾಲು ಕಡಿಮೆ ಕೊಡುತ್ತಿದೆ ಏಕೆ", "ಹಾಲು"),
            ("मेरी गाय का दूध कम हो गया है क्यों", "दूध"),
        ]:
            res = answer_question(db, question, NullProvider())
            assert res.mode == "extractive" and marker in res.answer, question
            assert (
                "SAMPLE" in res.citations[0].publisher
                or "नमूना" in res.citations[0].source_title
                or "ಮಾದರಿ" in res.citations[0].source_title
            )


# The suggestion buttons on the Ask screen. Each must reach the passage it is about.
SUGGESTED_QUESTIONS = [
    ("My cow has a fever and is not eating", "Fever and not eating"),
    ("How do I care for a newborn calf?", "Calf care"),
    ("Vaccination schedule for cattle", "Vaccination"),
    ("ಹಸುವಿಗೆ ಜ್ವರ ಇದೆ, ಮೇವು ತಿನ್ನುತ್ತಿಲ್ಲ", "ಜ್ವರ ಮತ್ತು ಮೇವು ತಿನ್ನದಿರುವುದು"),
    ("ಹುಟ್ಟಿದ ಕರುವಿನ ಆರೈಕೆ ಹೇಗೆ?", "ಕರುವಿನ ಆರೈಕೆ"),
    ("ಕಾಲು ಬಾಯಿ ರೋಗದ ಲಸಿಕೆ ಯಾವಾಗ?", "ಲಸಿಕೆ"),
    ("गाय को बुखार है और चारा नहीं खा रही", "बुखार और चारा न खाना"),
    ("नवजात बछड़े की देखभाल कैसे करें?", "बछड़े की देखभाल"),
    ("टीकाकरण कब करवाना चाहिए?", "टीकाकरण"),
]


@pytest.mark.parametrize(("question", "heading"), SUGGESTED_QUESTIONS)
def test_each_suggested_question_reaches_its_passage(factory, question, heading) -> None:
    from app.services.seed_knowledge import seed_knowledge

    with factory() as db:
        seed_knowledge(db)
        res = answer_question(db, question, NullProvider())
        assert res.mode == "extractive" and res.answer.startswith(heading), res.answer[:60]


def test_suggested_questions_are_the_ones_the_app_shows() -> None:
    i18n = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "i18n.ts"
    source = i18n.read_text(encoding="utf-8")
    assert [q for q, _ in SUGGESTED_QUESTIONS if f"'{q}'" not in source] == []


@pytest.mark.parametrize(
    ("question", "word"),
    [
        ("how do I fix a tractor engine", "veterinarian"),
        ("ಟ್ರಾಕ್ಟರ್ ಎಂಜಿನ್ ದುರಸ್ತಿ ಹೇಗೆ", "ಪಶುವೈದ್ಯರನ್ನು"),
        ("ट्रैक्टर का इंजन कैसे ठीक करें", "पशु चिकित्सक"),
    ],
)
def test_safety_note_and_no_answer_follow_the_question_language(factory, question, word) -> None:
    with factory() as db:
        res = answer_question(db, question, NullProvider())
        assert res.mode == "no_source"
        assert word in res.answer and word in res.uncertainty

