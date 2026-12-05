"""
Properties every schedule and every simulated match must have, checked on
inputs Hypothesis draws: any team count, any simulation seed. The example-based
tests beside this file pin known cases; these look for the case nobody wrote.
"""

import random
from collections import Counter

from hypothesis import given, settings
from hypothesis import strategies as st

from generation.match_generator import STAT_COLUMNS
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster
from utils.schedule_utils import build_round_robin_schedule

ON_COURT = 5
SHOT_PREFIXES = ("three_points", "two_points_int", "two_points_ext", "free_throws")
POINTS_PER_MADE = {"three_points": 3, "two_points_int": 2, "two_points_ext": 2, "free_throws": 1}

# One generator for the module: building it is what costs, not a match.
GENERATOR = build_generator()
HOME = roster(1)
AWAY = roster(1 + ROSTER_SIZE)
HOME_IDS = {player.id for player in HOME}


# --- Schedule ---------------------------------------------------------------

team_ids = st.lists(st.integers(1, 100_000), min_size=2, max_size=24, unique=True)


@given(team_ids)
def test_every_pair_meets_twice_once_at_each_home(teams):
    rounds = build_round_robin_schedule(teams)
    fixtures = Counter(pair for pairs in rounds for pair in pairs)
    expected = {(home, away) for home in teams for away in teams if home != away}
    assert set(fixtures) == expected
    assert set(fixtures.values()) == {1}


@given(team_ids)
def test_a_team_plays_at_most_once_a_matchday_and_sits_out_only_when_odd(teams):
    for pairs in build_round_robin_schedule(teams):
        playing = [team for pair in pairs for team in pair]
        assert len(playing) == len(set(playing))
        assert len(playing) == len(teams) - len(teams) % 2


# --- Simulated match --------------------------------------------------------

seeds = st.integers(0, 2**32 - 1)


def simulate(seed):
    random.seed(seed)
    return GENERATOR.simulate(HOME, AWAY, STARTS_AT)


@settings(max_examples=40)
@given(seeds)
def test_the_score_is_the_sum_of_the_players_points(seed):
    match = simulate(seed)
    home = sum(line["points"] for pid, line in match.box_score.items() if int(pid) in HOME_IDS)
    away = sum(line["points"] for pid, line in match.box_score.items() if int(pid) not in HOME_IDS)
    assert (home, away) == (match.home_score, match.away_score)
    assert match.home_score != match.away_score


@settings(max_examples=40)
@given(seeds)
def test_a_stat_line_is_consistent_with_itself(seed):
    for line in simulate(seed).box_score.values():
        assert all(line[column] >= 0 for column in STAT_COLUMNS)
        for prefix in SHOT_PREFIXES:
            assert line[f"{prefix}_made"] <= line[f"{prefix}_attempted"]
        assert line["points"] == sum(POINTS_PER_MADE[p] * line[f"{p}_made"] for p in SHOT_PREFIXES)


@settings(max_examples=40)
@given(seeds)
def test_five_players_a_side_are_on_court_from_tip_off_to_the_final_buzzer(seed):
    match = simulate(seed)
    lines = match.box_score.values()
    final_buzzer = max(end for line in lines for _, end in line["playtime_intervals"])
    for side in (HOME, AWAY):
        on_court = [0] * final_buzzer
        for player in side:
            line = match.box_score.get(str(player.id))
            for start, end in line["playtime_intervals"] if line else []:
                for second in range(start, end):
                    on_court[second] += 1
        assert set(on_court) == {ON_COURT}
