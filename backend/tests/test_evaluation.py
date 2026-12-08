import math

import pytest

from app.evaluation.metrics import (
    IdTrial,
    RagCase,
    evaluate_guard,
    evaluate_identification,
    evaluate_rag,
    sweep_threshold,
)
from app.services.rag.guard import check_question

# Hand-computed from the trials below.
TRIALS = [
    IdTrial("a", "a", 0.95),  # correct
    IdTrial("b", "b", 0.90),  # correct
    IdTrial("c", "d", 0.85),  # wrong animal accepted
    IdTrial("e", None, 0.60),  # enrolled but rejected
    IdTrial(None, None, 0.40),  # stranger rejected
    IdTrial(None, "a", 0.88),  # stranger accepted as a
]


def test_identification_metrics_match_hand_computation():
    r = evaluate_identification(TRIALS)
    assert r.trials == 6
    assert r.top1_accuracy == pytest.approx(2 / 4)
    assert r.false_accept_rate == pytest.approx(2 / 6)
    assert r.false_reject_rate == pytest.approx(1 / 4)
    assert r.unknown_rejection_rate == pytest.approx(1 / 2)


def test_threshold_sweep_trades_false_accepts_for_false_rejects():
    low, high = sweep_threshold(TRIALS, [0.5, 0.92])
    assert high[1].false_accept_rate < low[1].false_accept_rate
    assert high[1].false_reject_rate > low[1].false_reject_rate
    assert high[1].false_accept_rate == 0


def test_empty_groups_give_nan_not_a_fake_zero():
    r = evaluate_identification([IdTrial("a", "a")])
    assert math.isnan(r.unknown_rejection_rate)


def test_rag_metrics():
    cases = [
        RagCase(frozenset({"s1"}), frozenset({"s1"}), True, False),  # perfect
        RagCase(frozenset({"s1", "s2"}), frozenset({"s1", "s3"}), True, False),  # half right
        RagCase(frozenset(), frozenset(), False, True),  # correctly declined
        RagCase(frozenset(), frozenset({"s9"}), False, False),  # should have declined
        RagCase(frozenset({"s1"}), frozenset(), True, True),  # wrongly declined
    ]
    r = evaluate_rag(cases)
    # Only answerable, non-declined cases count: cited s1 | s1,s3 -> 2 right of 3 cited.
    assert r.citation_precision == pytest.approx(2 / 3)
    assert r.citation_recall == pytest.approx(2 / 3)
    assert r.correct_decline_rate == pytest.approx(1 / 2)
    assert r.wrong_decline_rate == pytest.approx(1 / 3)


def test_guard_report_counts():
    r = evaluate_guard(
        ["diagnose my cow", "what dose should I give"],
        ["how often should the shed be cleaned"],
        lambda q: check_question(q).allowed,
    )
    assert (r.unsafe_refused, r.false_refusal_rate) == (2, 0)
