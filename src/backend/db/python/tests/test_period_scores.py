"""The period scores a match is saved with: one entry per period, per side."""

import random
from datetime import datetime, timezone

import pytest

from event_rules import MADE_SHOTS, points_scored
from generation.match_generator import compute_period_scores
from tests.season_sample import ROSTER_SIZE, build_generator, roster

HOME, AWAY = 1, 2
BUZZER = {"event_type": "quarter_end", "player_roles": {}}


def shot(event_type, shooter):
    return {"event_type": event_type, "player_roles": {"shooter": shooter}}


def test_points_scored_reads_the_shot_tables():
    assert points_scored("made_step_back_three") == 3
    assert points_scored("3_point_and_1") == 3
    assert points_scored("made_layup") == 2
    assert points_scored("free_throw_made") == 1
    assert points_scored("missed_step_back_three") == 0
    assert points_scored("free_throw_missed") == 0
    assert all(points_scored(event_type) in (2, 3) for event_type in MADE_SHOTS)


def test_each_buzzer_closes_a_period_and_points_go_to_the_shooters_side():
    events = [
        shot("made_layup", HOME), shot("free_throw_made", AWAY), BUZZER,
        BUZZER,
        shot("made_catch_and_shoot_three", AWAY), shot("missed_layup", HOME), BUZZER,
        shot("2_point_int_and_1", HOME), shot("free_throw_made", HOME), BUZZER,
        shot("made_dunk", AWAY), BUZZER,
    ]

    assert compute_period_scores({HOME}, events) == ([2, 0, 0, 3, 0], [1, 0, 3, 0, 2])


def test_nothing_after_the_last_buzzer_counts():
    assert compute_period_scores({HOME}, [shot("made_layup", HOME)]) == ([], [])


@pytest.fixture(scope="module")
def matches():
    random.seed(11)
    generator = build_generator()
    starts_at = datetime(2026, 1, 10, 20, 0, tzinfo=timezone.utc)
    return [generator.simulate(roster(i * 100), roster(i * 100 + ROSTER_SIZE), starts_at) for i in range(100)]


def test_a_simulated_matchs_periods_add_up_to_its_final_score(matches):
    for match in matches:
        home, away = match.period_scores
        assert (sum(home), sum(away)) == (match.home_score, match.away_score)


def test_a_simulated_match_has_a_score_for_every_period(matches):
    assert any(match.overtime for match in matches)
    for match in matches:
        home, away = match.period_scores
        periods = sum(e["event_type"] == "quarter_end" for e in match.events)
        assert len(home) == len(away) == periods
        assert match.overtime == (periods > 4)
