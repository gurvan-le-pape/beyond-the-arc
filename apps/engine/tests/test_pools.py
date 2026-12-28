"""Divisions and pools, on numbers of teams worked out by hand."""

import random
from collections import Counter

import pytest

from engine.season.pools import Entry, draw, pyramid


def clubs(number, *, teams=1):
    """The first teams of all, then the second ones."""
    return [Entry(club, team) for team in range(1, teams + 1) for club in range(1, number + 1)]


def sizes(divisions):
    return [[len(pool) for pool in division] for division in divisions]


@pytest.mark.parametrize(
    ("teams", "expected"),
    [
        (8, [[8]]),
        (13, [[13]]),
        (15, [[15]]),
        (16, [[8], [8]]),
        (24, [[12], [12]]),
        (25, [[8], [9, 8]]),
        (36, [[12], [12, 12]]),
        (37, [[9], [9, 9], [10]]),
        (85, [[11], [11, 11], [10, 10, 10, 10], [12]]),
    ],
)
def test_one_pool_then_two_then_four(teams, expected):
    assert sizes(pyramid(random.Random(1), clubs(teams))) == expected


def test_every_number_of_teams_makes_pools_of_8_to_15():
    for teams in range(8, 400):
        divisions = pyramid(random.Random(teams), clubs(teams))
        pools = [pool for division in divisions for pool in division]
        assert sorted(entry for pool in pools for entry in pool) == clubs(teams)
        assert all(len(division) <= most for division, most in zip(divisions, [1, 2] + [4] * 50, strict=False))
        assert all(8 <= len(pool) <= 12 for pool in pools) or teams <= 15 or len(divisions[-1]) == 1
        assert all(8 <= len(pool) <= 15 for pool in pools)


def test_seven_teams_make_no_pool():
    chance, seven = random.Random(1), clubs(7)

    with pytest.raises(ValueError, match="No pool can be made of 7 teams"):
        pyramid(chance, seven)


def test_the_first_in_the_list_play_highest():
    first, second, _ = pyramid(random.Random(1), clubs(37))

    assert sorted(entry.club_id for pool in first for entry in pool) == list(range(1, 10))
    assert sorted(entry.club_id for pool in second for entry in pool) == list(range(10, 28))


def test_a_club_has_one_team_in_each_division_but_the_last():
    divisions = pyramid(random.Random(1), clubs(12, teams=5))

    # 60 teams of 12 clubs: twelve clubs fill one pool and no more.
    for division in divisions[:-1]:
        assert max(Counter(e.club_id for pool in division for e in pool).values()) == 1
    numbers = [{entry.number for pool in division for entry in pool} for division in divisions]
    assert all(max(above) <= min(below) for above, below in zip(numbers, numbers[1:], strict=False))


def test_a_division_has_only_the_pools_its_clubs_can_fill():
    # Ten clubs of six teams: ten a division, though the second could have two pools.
    assert sizes(pyramid(random.Random(1), clubs(10, teams=6)))[:2] == [[10], [10]]


def test_too_few_clubs_for_a_division_make_the_last_one_at_once():
    assert sizes(pyramid(random.Random(1), clubs(7, teams=3))) == [[11, 10]]


@pytest.mark.parametrize("seed", range(20))
def test_two_teams_of_a_club_share_a_pool_only_when_no_other_is_free(seed):
    entries = [*clubs(20), Entry(1, 2), Entry(1, 3), Entry(2, 2), Entry(3, 2), Entry(3, 3), Entry(3, 4)]

    pools = draw(random.Random(seed), entries, 3)

    assert sorted(map(len, pools)) == [8, 9, 9]
    of_club = [Counter(entry.club_id for entry in pool) for pool in pools]
    assert [count[1] for count in of_club] == [1, 1, 1]
    assert max(count[2] for count in of_club) == 1
    # Four teams for three pools: twice in one, and no more.
    assert sorted(count[3] for count in of_club) == [1, 1, 2]


def test_a_draw_changes_the_pools():
    draws = {tuple(sorted(draw(random.Random(seed), clubs(24), 2)[0])) for seed in range(10)}

    assert len(draws) == 10
