"""
The two clocks of a match (ADR 0008). The game clock, stored on every event as
`period` and `clock_seconds`, stops on whistles, free throws, late baskets and
between periods; `occurred_at`, the wall clock, runs on through all of them.

Neither clock runs backwards, the wall clock is never behind the game clock,
and a match lasts about as long as an amateur match does.
"""

import random
from statistics import mean

from simulation.match_simulator import (
    GAME_DURATION,
    OVERTIME_LENGTH,
    QUARTER_LENGTH,
    QUARTERS,
)
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster


def game_seconds(event) -> int:
    if event.period <= QUARTERS:
        end = event.period * QUARTER_LENGTH
    else:
        end = GAME_DURATION + (event.period - QUARTERS) * OVERTIME_LENGTH
    return end - event.clock_seconds


def matches():
    random.seed(17)
    generator = build_generator()
    return [generator.simulate(roster(i * 100), roster(i * 100 + ROSTER_SIZE), STARTS_AT) for i in range(150)]


MATCHES = matches()


def wall_seconds(event) -> float:
    return (event.occurred_at - STARTS_AT).total_seconds()


def test_neither_clock_runs_backwards():
    for match in MATCHES:
        games = [game_seconds(e) for e in match.events]
        walls = [e.occurred_at for e in match.events]
        assert games == sorted(games)
        assert walls == sorted(walls)


def test_the_wall_clock_is_never_behind_the_game_clock():
    for match in MATCHES:
        assert all(wall_seconds(e) >= game_seconds(e) for e in match.events)


def test_each_period_runs_its_clock_down_to_its_buzzer():
    for match in MATCHES:
        for event in match.events:
            assert event.period >= 1
            assert 0 <= event.clock_seconds <= (QUARTER_LENGTH if event.period <= QUARTERS else OVERTIME_LENGTH)
            if event.event_type == "quarter_end":
                assert event.clock_seconds == 0


def test_a_match_lasts_like_an_amateur_one():
    minutes = [wall_seconds(match.events[-1]) / 60 for match in MATCHES if not match.overtime]
    assert 75 <= mean(minutes) <= 100
    assert min(minutes) > 65
