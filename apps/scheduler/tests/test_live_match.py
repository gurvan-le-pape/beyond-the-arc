"""
A match played forward in steps (ADR 0008): what the live engine will do every
tick. Stepping must change nothing about the match, and no step may produce
anything past the second it was asked for.
"""

import math
import random
from datetime import timedelta

from hypothesis import given
from hypothesis import strategies as st

from simulation.coach import REGULATION_SECONDS, Coach
from simulation.match_simulator import GAME_DURATION, LiveMatch
from tests.season_sample import ROSTER_SIZE, STARTS_AT, roster


def signature(events):
    return [(e.event_type, e.occurred_at, tuple(sorted(e.player_roles.items())), e.shot_location) for e in events]


def play_in_steps(seed: int, steps: list[int]) -> tuple[LiveMatch, list[list]]:
    """Play a match to its end, advancing by each of `steps` wall seconds in turn, then the rest."""
    random.seed(seed)
    match = LiveMatch(roster(0), roster(ROSTER_SIZE), STARTS_AT)
    batches, second = [], -1
    for step in steps:
        second += step
        batches.append((second, match.advance(second)))
    batches.append((math.inf, match.advance(math.inf)))
    return match, batches


@given(seed=st.integers(0, 10_000), steps=st.lists(st.integers(1, 600), min_size=1, max_size=40))
def test_stepping_plays_the_same_match_as_one_go(seed, steps):
    stepped, batches = play_in_steps(seed, steps)
    whole, _ = play_in_steps(seed, [])

    assert signature([e for _, batch in batches for e in batch]) == signature(whole.events)
    assert stepped.score == whole.score
    assert stepped.result().playtimes == whole.result().playtimes


@given(seed=st.integers(0, 10_000), steps=st.lists(st.integers(1, 600), min_size=1, max_size=40))
def test_a_step_returns_nothing_past_the_second_it_was_asked_for(seed, steps):
    _, batches = play_in_steps(seed, steps)
    for until, batch in batches[:-1]:
        for event in batch:
            assert (event.occurred_at - STARTS_AT).total_seconds() < until + 1, (until, event.event_type)


def test_a_match_is_not_over_until_its_final_buzzer():
    random.seed(4)
    match = LiveMatch(roster(0), roster(ROSTER_SIZE), STARTS_AT)
    # Forty minutes of wall time: stoppages and half-time leave the match
    # well short of its end.
    match.advance(GAME_DURATION)

    assert not match.finished
    assert match.time < GAME_DURATION

    match.advance(math.inf)
    assert match.finished


def test_the_coach_changes_players_only_at_the_moment_it_is_offered():
    random.seed(9)
    coach = Coach(roster(0))
    seconds = range(0, REGULATION_SECONDS, 7)
    changes = [(second, change) for second in seconds for change in coach.substitutions_at(second)]

    assert changes
    assert all(change["time"] == second for second, change in changes)


def test_the_rotation_stops_at_the_end_of_regulation():
    random.seed(9)
    coach = Coach(roster(0))
    for second in range(REGULATION_SECONDS):
        coach.substitutions_at(second)

    assert all(coach.substitutions_at(second) == [] for second in range(REGULATION_SECONDS, REGULATION_SECONDS + 600))
    assert REGULATION_SECONDS == GAME_DURATION


def test_second_by_second_no_step_returns_an_event_past_its_second():
    # Every second of play, late-game stoppages and timeouts included: what a
    # live engine asks for, which a random handful of steps can miss.
    for seed in range(40):
        random.seed(seed)
        match = LiveMatch(roster(0), roster(ROSTER_SIZE), STARTS_AT)
        second = 0
        while not match.finished:
            for event in match.advance(second):
                assert event.occurred_at < STARTS_AT + timedelta(seconds=second + 1)
            second += 1
