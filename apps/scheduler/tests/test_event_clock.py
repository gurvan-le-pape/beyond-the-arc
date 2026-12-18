"""
Every event carries its game clock (the period and the seconds left in it),
written to `match_events` for the API to read rather than derive (ADR 0008).

While matches run without stoppages, the stored clock must say what the
timestamp encodes, as the backend's `matchClock` reads it. The one exception is
a substitution made in the break on a buzzer: the coach makes it before the
next period starts, so it carries the next period's full clock, where the
timestamp alone would put it at 0 left in the period it follows.
"""

import random

from simulation.match_simulator import (
    GAME_DURATION,
    OVERTIME_LENGTH,
    QUARTER_LENGTH,
    QUARTERS,
)
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster


def derived_clock(seconds: int) -> tuple[int, int]:
    """The backend's matchClock: periods are (start, buzzer], tip-off in the first."""
    if seconds <= GAME_DURATION:
        period = max(1, -(-seconds // QUARTER_LENGTH))
        return period, period * QUARTER_LENGTH - seconds
    overtime = -(-(seconds - GAME_DURATION) // OVERTIME_LENGTH)
    return QUARTERS + overtime, GAME_DURATION + overtime * OVERTIME_LENGTH - seconds


def matches():
    random.seed(17)
    generator = build_generator()
    return [generator.simulate(roster(i * 100), roster(i * 100 + ROSTER_SIZE), STARTS_AT) for i in range(150)]


def test_the_stored_clock_is_the_one_the_timestamp_encodes():
    breaks = 0
    for match in matches():
        for event in match.events:
            seconds = int((event.occurred_at - STARTS_AT).total_seconds())
            stored = (event.period, event.clock_seconds)
            if event.event_type == "substitution" and stored != derived_clock(seconds):
                period_length = QUARTER_LENGTH if event.period <= QUARTERS else OVERTIME_LENGTH
                assert derived_clock(seconds) == (event.period - 1, 0)
                assert event.clock_seconds == period_length
                breaks += 1
                continue
            assert stored == derived_clock(seconds), (event.event_type, seconds)
    assert breaks > 0


def test_each_period_runs_its_clock_down_to_its_buzzer():
    for match in matches():
        for event in match.events:
            assert event.period >= 1
            assert 0 <= event.clock_seconds <= (QUARTER_LENGTH if event.period <= QUARTERS else OVERTIME_LENGTH)
            if event.event_type == "quarter_end":
                assert event.clock_seconds == 0
