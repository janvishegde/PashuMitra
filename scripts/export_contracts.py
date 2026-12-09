"""Writes contracts/openapi.json from the live FastAPI app (BL-11.10).

Run:  ./pashumitra/bin/python scripts/export_contracts.py
The backend test fails when this file is out of date, and the frontend test checks that every
field the frontend reads still exists in it. Regenerate only for an intended API change.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.main import create_app  # noqa: E402


def render() -> str:
    return json.dumps(create_app().openapi(), indent=2, sort_keys=True) + "\n"


if __name__ == "__main__":
    (ROOT / "contracts" / "openapi.json").write_text(render())
    print("wrote contracts/openapi.json")
