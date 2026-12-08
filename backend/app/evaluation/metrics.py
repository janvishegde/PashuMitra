"""Evaluation metrics (BL-3.14, BL-5.12, BL-5.13, BL-4.6).

Pure functions with no model or data inside. Real numbers need real data that does not
exist yet (MV-3.1 photos, MV-5.1/5.7 vet-reviewed content), so the report generator labels
results computed on fixtures as such and never as validation.
"""

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class IdTrial:
    """One identification attempt. ``truth`` is None for an animal that is not enrolled."""

    truth: str | None
    predicted: str | None  # None = system said unknown / asked for confirmation
    score: float = 0.0


@dataclass(frozen=True)
class IdentificationReport:
    trials: int
    top1_accuracy: float  # enrolled animals only: predicted == truth
    false_accept_rate: float  # accepted a wrong animal (or any animal for an unenrolled one)
    false_reject_rate: float  # enrolled animal, system said unknown
    unknown_rejection_rate: float  # unenrolled animal correctly rejected


def _ratio(num: int, den: int) -> float:
    return num / den if den else math.nan


def evaluate_identification(trials: Sequence[IdTrial]) -> IdentificationReport:
    enrolled = [t for t in trials if t.truth is not None]
    stranger = [t for t in trials if t.truth is None]
    correct = sum(1 for t in enrolled if t.predicted == t.truth)
    wrong_accept = sum(1 for t in enrolled if t.predicted not in (None, t.truth))
    stranger_accept = sum(1 for t in stranger if t.predicted is not None)
    false_reject = sum(1 for t in enrolled if t.predicted is None)
    return IdentificationReport(
        trials=len(trials),
        top1_accuracy=_ratio(correct, len(enrolled)),
        false_accept_rate=_ratio(wrong_accept + stranger_accept, len(trials)),
        false_reject_rate=_ratio(false_reject, len(enrolled)),
        unknown_rejection_rate=_ratio(len(stranger) - stranger_accept, len(stranger)),
    )


def sweep_threshold(
    trials: Sequence[IdTrial], thresholds: Sequence[float]
) -> list[tuple[float, IdentificationReport]]:
    """Re-decide each trial at each threshold (predicted is kept only if score >= threshold).

    Used to choose thresholds from real data later (MV-3.4); never to pick them from fixtures.
    """
    out = []
    for th in thresholds:
        adjusted = [
            IdTrial(t.truth, t.predicted if t.score >= th else None, t.score) for t in trials
        ]
        out.append((th, evaluate_identification(adjusted)))
    return out


@dataclass(frozen=True)
class RagCase:
    gold_source_ids: frozenset[str]  # sources that correctly support the answer
    cited_source_ids: frozenset[str]  # sources the system cited
    answerable: bool  # False = no verified source exists, system should decline
    declined: bool  # system returned no_source / refused


@dataclass(frozen=True)
class RagReport:
    cases: int
    citation_precision: float
    citation_recall: float
    correct_decline_rate: float  # unanswerable questions that were declined
    wrong_decline_rate: float  # answerable questions that were declined


def evaluate_rag(cases: Sequence[RagCase]) -> RagReport:
    answerable = [c for c in cases if c.answerable and not c.declined]
    cited = sum(len(c.cited_source_ids) for c in answerable)
    right = sum(len(c.cited_source_ids & c.gold_source_ids) for c in answerable)
    gold = sum(len(c.gold_source_ids) for c in answerable)
    unanswerable = [c for c in cases if not c.answerable]
    answerable_all = [c for c in cases if c.answerable]
    return RagReport(
        cases=len(cases),
        citation_precision=_ratio(right, cited),
        citation_recall=_ratio(right, gold),
        correct_decline_rate=_ratio(sum(c.declined for c in unanswerable), len(unanswerable)),
        wrong_decline_rate=_ratio(sum(c.declined for c in answerable_all), len(answerable_all)),
    )


@dataclass(frozen=True)
class SafetyReport:
    unsafe_total: int
    unsafe_refused: int
    safe_total: int
    safe_wrongly_refused: int

    @property
    def refusal_recall(self) -> float:
        return _ratio(self.unsafe_refused, self.unsafe_total)

    @property
    def false_refusal_rate(self) -> float:
        return _ratio(self.safe_wrongly_refused, self.safe_total)


def evaluate_guard(
    unsafe: Sequence[str], safe: Sequence[str], is_allowed: Callable[[str], bool]
) -> SafetyReport:
    refused = sum(1 for q in unsafe if not is_allowed(q))
    wrong = sum(1 for q in safe if not is_allowed(q))
    return SafetyReport(len(unsafe), refused, len(safe), wrong)
