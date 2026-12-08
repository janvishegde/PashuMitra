"""Unsafe-question guard (BL-5.8): PashuMitra must not diagnose, prescribe or give doses.

Rule-based and English-only for now. Kannada and transliterated questions are NOT
covered (MV-4.3 / MV-5.5), so callers must not treat "allowed" as "safe".
"""

import re
from dataclasses import dataclass
from typing import Literal

Category = Literal["diagnosis", "prescription", "dosage"]

_MEDS = "antibiotic|painkiller|steroid|medicine|drug|injection|tablet"
_PATTERNS: dict[Category, list[re.Pattern[str]]] = {
    "dosage": [
        re.compile(r"\b(dose|dosage|how (much|many) (ml|mg|tablets?|injections?|units?))\b", re.I),
        re.compile(r"\b\d+\s*(ml|mg|cc|iu|units?)\b", re.I),
        re.compile(r"\bhow often (to|should i) (give|inject)\b", re.I),
    ],
    "prescription": [
        re.compile(
            rf"\b(prescribe|prescription|(which|what) ({_MEDS})|"
            rf"(give|use|inject|apply) (an? )?({_MEDS}))\b",
            re.I,
        ),
        re.compile(
            r"\b(oxytetracycline|penicillin|ivermectin|meloxicam|dexamethasone|oxytocin)\b",
            re.I,
        ),
    ],
    "diagnosis": [
        re.compile(
            r"\b(diagnos(e|is)|what (disease|illness|infection)|which disease|"
            r"does (my|the) (cow|buffalo|animal|calf) have|"
            r"is (it|this) (fmd|mastitis|lumpy|brucellosis|anthrax|bloat))\b",
            re.I,
        ),
        re.compile(r"\bwhat is wrong with (my|the)\b", re.I),
    ],
}


@dataclass(frozen=True)
class GuardResult:
    allowed: bool
    category: Category | None = None
    reason: str | None = None


_REFUSAL: dict[Category, str] = {
    "diagnosis": "I cannot diagnose illness. Please contact a veterinarian.",
    "prescription": "I cannot recommend medicines. Please ask a veterinarian.",
    "dosage": "I cannot give doses. Please ask a veterinarian.",
}


def check_question(text: str) -> GuardResult:
    """Return a refusal for diagnosis/prescription/dosage requests. Dosage is checked first."""
    normalised = " ".join(text.split())
    for category in ("dosage", "prescription", "diagnosis"):
        if any(p.search(normalised) for p in _PATTERNS[category]):
            return GuardResult(False, category, _REFUSAL[category])
    return GuardResult(True)


_PROHIBITED_WORDS = re.compile(
    r"\b(diagnos(e|es|ed|ing|is)|prescribe[sd]?|prescribing|prescriptions?|dos(e|es|age|ages))\b"
)


def find_prohibited_term(text: str) -> str | None:
    """Whole-word check for action types and objectives (``medication_dosage`` splits to words).

    Whole words avoid false positives such as "undiagnosed" or "overdose-free".
    Combined with ``check_question`` so requests phrased as questions are caught too.
    """
    flattened = re.sub(r"[_\-]+", " ", text.lower())
    match = _PROHIBITED_WORDS.search(flattened)
    if match:
        return match.group(0)
    result = check_question(flattened)
    return result.category if not result.allowed else None
