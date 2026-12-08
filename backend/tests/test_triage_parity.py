import json
from pathlib import Path

import pytest

from app.services.triage import RULES_PATH, evaluate_triage, load_rules

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = json.loads((ROOT / "shared" / "triage-fixtures.json").read_text())["cases"]


def test_rules_file_identical_to_frontend_copy():
    frontend = ROOT / "frontend" / "src" / "triage" / "triage-rules.json"
    assert RULES_PATH.read_text() == frontend.read_text()


@pytest.mark.parametrize("case", FIXTURES, ids=[c["name"] for c in FIXTURES])
def test_shared_fixture(case):
    out = evaluate_triage(case["answers"])
    assert out.urgency == case["expected_urgency"]
    assert sorted(out.matched_question_ids) == case["expected_matched"]


def test_rules_unreviewed_and_result_marks_it():
    assert load_rules()["review_status"] == "unreviewed"
    assert evaluate_triage({}).reviewed is False
