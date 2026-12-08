"""Backend mirror of the on-device warning-sign checklist (BL-5.5).

Same rules file and same logic as ``frontend/src/triage/triage.ts``; shared fixtures in
``shared/triage-fixtures.json`` and a file-equality test keep the two from drifting.
It never names a disease, medicine or dose. The rules are unreviewed until MV-5.1.
"""

import json
from collections.abc import Mapping
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

RULES_PATH = Path(__file__).with_name("triage_rules.json")


@lru_cache(maxsize=1)
def load_rules() -> dict[str, Any]:
    return json.loads(RULES_PATH.read_text(encoding="utf-8"))


@dataclass(frozen=True)
class TriageOutcome:
    urgency: str
    matched_question_ids: list[str]
    unanswered_ids: list[str]
    rules_version: str
    reviewed: bool


def evaluate_triage(
    answers: Mapping[str, str | None], rules: dict[str, Any] | None = None
) -> TriageOutcome:
    rules = rules or load_rules()
    matched: list[str] = []
    unanswered: list[str] = []
    urgent_hit = soon_hit = False
    for question in rules["questions"]:
        answer = answers.get(question["id"])
        if answer is None:
            unanswered.append(question["id"])
        elif answer in ("yes", "unsure"):  # "unsure" counts as a warning, never as "no"
            matched.append(question["id"])
            if question["level"] == "urgent":
                urgent_hit = True
            else:
                soon_hit = True
    if urgent_hit:
        urgency = "urgent"
    elif unanswered:
        urgency = "incomplete"
    elif soon_hit:
        urgency = "see_vet_soon"
    else:
        urgency = "monitor"
    return TriageOutcome(
        urgency, matched, unanswered, rules["rules_version"], rules["review_status"] == "reviewed"
    )
