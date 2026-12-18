"""
Periods in simulated matches: four quarters, then overtime until someone leads.

Each period's events carry its game clock, and its `quarter_end` sits exactly
on its buzzer. Play stops for a break after every period but the last, longer
at half-time, and the game clock stands still through it.
"""

import random
from datetime import timedelta

import pytest

from simulation.coach import ON_COURT
from simulation.match_simulator import (
    GAME_DURATION,
    OVERTIME_LENGTH,
    QUARTER_LENGTH,
    QUARTERS,
)
from simulation.tuning import HALF_TIME_SECONDS, QUARTER_BREAK_SECONDS
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster

REGULATION_BUZZERS = [QUARTER_LENGTH * q for q in range(1, QUARTERS + 1)]


@pytest.fixture(scope="module")
def matches():
    random.seed(3)
    generator = build_generator()
    return [
        (generator.simulate(roster(i * 100), roster(i * 100 + ROSTER_SIZE), STARTS_AT), i * 100)
        for i in range(150)
    ]


def game_seconds(event) -> int:
    """Game time from tip-off to the event, from its stored clock."""
    if event.period <= QUARTERS:
        end = event.period * QUARTER_LENGTH
    else:
        end = GAME_DURATION + (event.period - QUARTERS) * OVERTIME_LENGTH
    return end - event.clock_seconds


def quarter_ends(match):
    return [(index, e) for index, e in enumerate(match.events) if e.event_type == "quarter_end"]


def buzzers(match):
    return [game_seconds(e) for _, e in quarter_ends(match)]


def test_the_sample_contains_overtime(matches):
    assert any(match.overtime for match, _ in matches)


def test_every_period_ends_on_its_buzzer(matches):
    for match, _ in matches:
        ends = buzzers(match)
        overtimes = [GAME_DURATION + OVERTIME_LENGTH * n for n in range(1, len(ends) - QUARTERS + 1)]

        assert ends == REGULATION_BUZZERS + overtimes
        assert [e.period for _, e in quarter_ends(match)] == list(range(1, len(ends) + 1))
        assert match.overtime == (len(ends) > QUARTERS)


def test_play_resumes_only_after_the_break(matches):
    for match, _ in matches:
        for index, end in quarter_ends(match)[:-1]:
            following = match.events[index + 1]
            break_seconds = HALF_TIME_SECONDS if end.period == QUARTERS // 2 else QUARTER_BREAK_SECONDS

            assert following.occurred_at - end.occurred_at >= timedelta(seconds=break_seconds)
            assert following.period == end.period + 1


def test_each_side_fields_five_for_the_whole_game(matches):
    for match, home_first_id in matches:
        length = buzzers(match)[-1]
        home_ids = range(home_first_id, home_first_id + ROSTER_SIZE)
        on_court = {"home": 0, "away": 0}
        for player_id, entry in match.box_score.items():
            side = "home" if int(player_id) in home_ids else "away"
            on_court[side] += sum(end - start for start, end in entry["playtime_intervals"])

        assert on_court == {"home": ON_COURT * length, "away": ON_COURT * length}
        assert length >= GAME_DURATION
