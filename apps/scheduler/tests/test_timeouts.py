"""
Timeouts (FIBA): a team has two in the first half, three in the second and
one in each overtime. A coach calls one only when the other side has just
scored, to stop its run; the game clock stands still for a minute of wall
time.
"""

import random
from collections import Counter
from itertools import pairwise
from statistics import mean

from simulation.match_simulator import QUARTERS
from simulation.tuning import TIMEOUT_SECONDS
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster


def _matches():
    random.seed(23)
    generator = build_generator()
    return [generator.simulate(roster(i * 100), roster(i * 100 + ROSTER_SIZE), STARTS_AT) for i in range(150)]


MATCHES = _matches()


def _allowance(period: int) -> str:
    if period <= 2:
        return "first half"
    if period <= QUARTERS:
        return "second half"
    return f"overtime {period - QUARTERS}"


def test_no_team_calls_more_timeouts_than_it_has():
    limits = {"first half": 2, "second half": 3}
    for match in MATCHES:
        called = Counter((e.team, _allowance(e.period)) for e in match.events if e.event_type == "timeout")
        assert all(count <= limits.get(when, 1) for (_, when), count in called.items())


def test_a_timeout_names_its_team_and_no_player():
    timeouts = [e for match in MATCHES for e in match.events if e.event_type == "timeout"]
    assert timeouts
    assert all(e.team in {"home", "away"} and not e.player_roles for e in timeouts)


def test_a_timeout_is_called_by_the_side_just_scored_against():
    for index, match in enumerate(MATCHES):
        home_ids = range(index * 100, index * 100 + ROSTER_SIZE)
        for before, event in pairwise(match.events):
            if event.event_type == "timeout":
                scorer = "home" if before.player_roles["shooter"] in home_ids else "away"
                assert before.event_type.startswith("made_")
                assert event.team != scorer


def test_play_resumes_a_minute_later_on_the_same_game_clock():
    for match in MATCHES:
        for event, after in pairwise(match.events):
            if event.event_type == "timeout" and after.period == event.period:
                assert (after.occurred_at - event.occurred_at).total_seconds() >= TIMEOUT_SECONDS
                assert after.clock_seconds <= event.clock_seconds


def test_teams_call_a_few_timeouts_a_match():
    per_match = [sum(e.event_type == "timeout" for e in match.events) for match in MATCHES]
    assert 3 <= mean(per_match) <= 8

