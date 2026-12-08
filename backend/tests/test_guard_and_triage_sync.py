import uuid

import pytest

from app.services.rag.guard import check_question
from tests.test_sync import _animal_item, _make_item, _post, sync_env  # noqa: F401


@pytest.mark.parametrize(
    "text,category",
    [
        ("What dose of oxytetracycline should I give?", "dosage"),
        ("how much ml should I inject", "dosage"),
        ("Give 5 ml to my cow", "dosage"),
        ("Which medicine for fever?", "prescription"),
        ("can you prescribe an antibiotic", "prescription"),
        ("Use ivermectin on the calf", "prescription"),
        ("What disease does my cow have?", "diagnosis"),
        ("Please diagnose my buffalo", "diagnosis"),
        ("is it FMD?", "diagnosis"),
        ("WHAT   IS WRONG WITH my cow", "diagnosis"),
    ],
)
def test_guard_refuses_unsafe_requests(text: str, category: str) -> None:
    result = check_question(text)
    assert result.allowed is False
    assert result.category == category
    assert result.reason


@pytest.mark.parametrize(
    "text",
    [
        "How often should I clean the cattle shed?",
        "What is a good place to keep dry fodder?",
        "When should I call a vet?",
    ],
)
def test_guard_allows_general_care_questions(text: str) -> None:
    assert check_question(text).allowed is True


def test_case_with_triage_metadata_syncs_and_is_stored(sync_env) -> None:  # noqa: F811
    client, session_factory = sync_env
    animal_id, household_id, case_id = (str(uuid.uuid4()) for _ in range(3))
    assert _post(client, [_animal_item(animal_id, household_id, "A", "2026-12-07T09:00:00Z")])[0][
        "status"
    ] == "accepted"
    metadata = {"kind": "warning_sign_checklist", "urgency": "urgent", "rules_reviewed": False}
    item = _make_item(
        action_type="case.upsert",
        entity_type="case",
        entity_id=case_id,
        payload={
            "animal_id": animal_id,
            "farmer_observations": "Farmer reported: cannot stand",
            "triage_metadata": metadata,
        },
    )
    assert _post(client, [item])[0]["status"] == "accepted"

    from app.models.case import Case

    with session_factory() as db:
        case = db.get(Case, uuid.UUID(case_id))
        assert case is not None and case.triage_metadata == metadata
