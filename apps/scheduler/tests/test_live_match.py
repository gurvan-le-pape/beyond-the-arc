"""
A match played forward in steps (ADR 0008): what the live engine will do every
tick. Stepping must change nothing about the match, and no step may produce
anything past the second it was asked for.
"""

import math
import random

from hypothesis import given
from hypothesis import strategies as st

from simulation.coach import REGULATION_SECONDS, Coach
from simulation.match_simulator import GAME_DURATION, LiveMatch
from tests.season_sample import ROSTER_SIZE, STARTS_AT, roster


def signature(events):
    return [(e.event_type, e.occurred_at, tuple(sorted(e.player_roles.items())), e.shot_location) for e in events]


def play_in_steps(seed: int, steps: list[int]) -> tuple[LiveMatch, list[list]]:
    """Play a match to its end, advancing by each of `steps` seconds in turn, then the rest."""
    random.seed(seed)
    match = LiveMatch(roster(0), roster(ROSTER_SIZE), STARTS_AT)
    batches, second = [], -1
    for step in steps:
        second += step
        batches.append((second, match.advance(second)))
    batches.append((math.inf, match.advance(math.inf)))
    return match, batches


@given(seed=st.integers(0, 10_000), steps=st.lists(st.integers(1, 400), min_size=1, max_size=40))
def test_stepping_plays_the_same_match_as_one_go(seed, steps):
    stepped, batches = play_in_steps(seed, steps)
    whole, _ = play_in_steps(seed, [])

    assert signature([e for _, batch in batches for e in batch]) == signature(whole.events)
    assert stepped.score == whole.score
    assert stepped.result().playtimes == whole.result().playtimes


@given(seed=st.integers(0, 10_000), steps=st.lists(st.integers(1, 400), min_size=1, max_size=40))
def test_a_step_returns_nothing_past_the_second_it_was_asked_for(seed, steps):
    _, batches = play_in_steps(seed, steps)
    for until, batch in batches[:-1]:
        for event in batch:
            assert (event.occurred_at - STARTS_AT).total_seconds() < until + 1, (until, event.event_type)


def test_a_match_is_not_over_until_its_final_buzzer():
    random.seed(4)
    match = LiveMatch(roster(0), roster(ROSTER_SIZE), STARTS_AT)
    match.advance(GAME_DURATION - 1)

    assert not match.finished
    assert match.period == 4

    match.advance(math.inf)
    assert match.finished


def test_the_coach_decides_nothing_past_the_second_it_is_asked_about():
    random.seed(9)
    coach = Coach(roster(0))
    first_half = coach.substitutions_until(1200)
    second_half = coach.substitutions_until(REGULATION_SECONDS)

    assert first_half and second_half
    assert all(change["time"] <= 1200 for change in first_half)
    assert all(1200 < change["time"] < REGULATION_SECONDS for change in second_half)


def test_the_rotation_stops_at_the_end_of_regulation():
    random.seed(9)
    coach = Coach(roster(0))
    coach.substitutions_until(REGULATION_SECONDS)

    assert coach.substitutions_until(REGULATION_SECONDS + 600) == []
    assert REGULATION_SECONDS == GAME_DURATION
