"""Schema contract tests (BL-11.10).

1. contracts/openapi.json must equal what the app generates now. A changed API shape fails here
   until `scripts/export_contracts.py` is rerun on purpose.
2. Every field the frontend reads (contracts/frontend-consumes.json) must exist in the
   response schema, so removing or renaming a field breaks a test instead of a phone.
"""

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

from export_contracts import render  # noqa: E402

SPEC = json.loads((ROOT / "contracts" / "openapi.json").read_text())
CONSUMERS = json.loads((ROOT / "contracts" / "frontend-consumes.json").read_text())["consumers"]


def resolve(schema: dict[str, Any]) -> dict[str, Any]:
    while "$ref" in schema:
        schema = SPEC["components"]["schemas"][schema["$ref"].split("/")[-1]]
    if "anyOf" in schema:
        options = [resolve(o) for o in schema["anyOf"] if o.get("type") != "null"]
        return options[0] if options else {}
    return schema


def response_schema(method: str, path: str, status: str) -> dict[str, Any]:
    op = SPEC["paths"][path][method]
    return resolve(op["responses"][status]["content"]["application/json"]["schema"])


def properties(schema: dict[str, Any]) -> set[str]:
    return set(schema.get("properties", {}))


def test_committed_openapi_matches_the_app() -> None:
    committed = (ROOT / "contracts" / "openapi.json").read_text()
    assert committed == render(), (
        "API shape changed. If intended, run: ./pashumitra/bin/python scripts/export_contracts.py"
    )


def test_every_consumed_field_exists_in_the_response_schema() -> None:
    problems: list[str] = []
    for c in CONSUMERS:
        where = f"{c['method'].upper()} {c['path']}"
        if c["path"] not in SPEC["paths"] or c["method"] not in SPEC["paths"][c["path"]]:
            problems.append(f"{where}: endpoint missing")
            continue
        schema = response_schema(c["method"], c["path"], c["status"])
        if c.get("mapOf"):
            extra = resolve(schema.get("additionalProperties", {}))
            if extra.get("type") != c["mapOf"]:
                problems.append(f"{where}: expected map of {c['mapOf']}")
            continue
        if c.get("items"):
            if schema.get("type") != "array":
                problems.append(f"{where}: expected a list")
                continue
            schema = resolve(schema["items"])
        missing = set(c["fields"]) - properties(schema)
        if missing:
            problems.append(f"{where}: missing {sorted(missing)}")
        if c.get("itemsOf"):
            item = resolve(schema["properties"][c["itemsOf"]]["items"])
            gone = set(c["itemFields"]) - properties(item)
            if gone:
                problems.append(f"{where}: {c['itemsOf']} items missing {sorted(gone)}")
    assert not problems, "\n".join(problems)


def test_consumed_endpoints_have_typed_responses() -> None:
    """A bare `object` response has no checkable fields, so the contract would be empty."""
    for c in CONSUMERS:
        if c.get("mapOf"):
            continue
        schema = response_schema(c["method"], c["path"], c["status"])
        if c.get("items"):
            schema = resolve(schema["items"])
        assert schema.get("properties"), f"{c['method'].upper()} {c['path']} is untyped"
