"""Writes docs/EVALUATION-REPORT.md from what can be measured today (BL-11.12).

Only the triage fixtures are measurable: they are hand-derived, NOT field data. Identification,
speech (WER), retrieval quality and agent evaluation need real data and are reported as NOT RUN.
Run: pashumitra/bin/python scripts/eval_report.py  (from the repository root)
"""

import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.services.triage import evaluate_triage, load_rules  # noqa: E402


def main() -> None:
    cases = json.loads((ROOT / "shared" / "triage-fixtures.json").read_text())["cases"]
    ok = urgent_missed = 0
    for c in cases:
        out = evaluate_triage(c["answers"])
        match = out.urgency == c["expected_urgency"]
        ok += match
        if c["expected_urgency"] == "urgent" and out.urgency != "urgent":
            urgent_missed += 1
    rules = load_rules()["review_status"]
    lines = [
        "# Evaluation report (generated)",
        "",
        f"Generated {date.today().isoformat()} by `scripts/eval_report.py`. Do not edit by hand.",
        "",
        "| Area | Result | Basis |",
        "|---|---|---|",
        f"| Triage rules vs fixtures | {ok}/{len(cases)} match; urgent cases missed: {urgent_missed} "
        f"| {len(cases)} hand-derived fixtures; rules `{rules}` (MV-5.1). Not clinical validation. |",
        "| Animal identification | NOT RUN | needs consented muzzle photos (MV-3.1, 3.3) |",
        "| Speech recognition WER | NOT RUN | needs real recordings (MV-4.2, 4.3) |",
        "| Retrieval and answer quality | NOT RUN | needs a reviewed corpus (MV-5.7) |",
        "| Agent outcomes | NOT RUN | needs real vets and trials |",
        "",
        "These numbers say the code matches the written rules, not that the rules are right.",
        "",
    ]
    (ROOT / "docs" / "EVALUATION-REPORT.md").write_text("\n".join(lines))
    print(f"triage fixtures: {ok}/{len(cases)}")


if __name__ == "__main__":
    main()
