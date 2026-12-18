"""
The acceptance criterion of ADR 0008, held to account in both directions: the
current simulator, on a seed the baseline was not captured with, passes it, and
an engine that plays measurably different basketball fails it.
"""

import pytest

from tests.engine_acceptance import (
    BASELINE_SEED,
    MATCHES,
    PlayedMatch,
    current_engine,
    evaluate,
    ks_p,
    load_baseline,
    play_sample,
    render,
    tost_p,
)


@pytest.fixture(scope="module")
def baseline():
    return load_baseline()


def test_the_baseline_was_captured_from_the_full_sample(baseline):
    assert baseline["matches"] == MATCHES
    assert len(baseline["total_points"]) == MATCHES


def test_the_current_simulator_passes_on_a_fresh_seed(baseline):
    checks = evaluate(
        baseline, play_sample(current_engine(), MATCHES, BASELINE_SEED + 1)
    )
    assert all(c.passed for c in checks), render(checks)


def test_an_engine_that_plays_differently_fails(baseline):
    """One assist fewer per team and game (about 8%), and one point more per side: both caught."""
    play = current_engine()

    def different(home, away) -> PlayedMatch:
        played = play(home, away)
        for lines in (played.home_lines, played.away_lines):
            passer = next((line for line in lines if line["assists"]), None)
            if passer:
                passer["assists"] -= 1
        played.home_score += 1
        played.away_score += 1
        return played

    failed = {
        c.name
        for c in evaluate(baseline, play_sample(different, MATCHES, BASELINE_SEED + 1))
        if not c.passed
    }
    assert "assists" in failed
    assert "total_points" in failed


def test_tost_accepts_a_small_difference_and_rejects_a_large_one():
    before = {"mean": 10.0, "sd": 2.0, "n": 4000}
    assert tost_p(before, {"mean": 10.05, "sd": 2.0, "n": 4000}, margin=0.3) < 0.05
    assert tost_p(before, {"mean": 10.5, "sd": 2.0, "n": 4000}, margin=0.3) > 0.05


def test_ks_tells_the_same_distribution_from_a_shifted_one():
    sample = list(range(100)) * 20
    assert ks_p(sample, sample) == 1.0
    assert ks_p(sample, [value + 10 for value in sample]) < 0.01
