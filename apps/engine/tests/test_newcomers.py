"""Who stops, who starts and where, on examples made by hand."""

import random
from collections import Counter
from datetime import date

import pytest

from engine.season import newcomers, players
from engine.season.newcomers import _Joining, next_registrations
from engine.season.players import Player, Registration, grown
from engine.shared.ages import category_of

# Three clubs of one department, and one of another.
COMMITTEE_OF = {1: 29, 2: 29, 3: 29, 9: 56}
SEASON = 2027


def players_of(club, ages, gender="male", season=SEASON, start=0, position="C"):
    return [
        Registration(
            Player(start + n, f"{club} {start + n}", gender, date(season - age, 5, 1), position),
            season, club, category_of(season - age, gender, season), 150,
        )
        for n, age in enumerate(ages, start=1)
    ]


def joined(staying, teams_before, places, sizes=None, seed=1):
    joining = _Joining(random.Random(seed), staying, teams_before, COMMITTEE_OF, 1000, SEASON)
    joining.join(places, Counter(sizes or {}))
    return joining.registrations


@pytest.mark.parametrize("seed", range(5))
def test_newcomers_go_first_where_the_fewest_keep_a_team(seed):
    # The first club lacks one player for the team it had, the second two. The third, by far
    # the largest, has all its teams.
    staying = [
        *players_of(1, [11] * 7), *players_of(2, [11] * 6, start=100), *players_of(3, [11] * 24, start=200),
    ]
    before = {(1, "male", "U13"): 1, (2, "male", "U13"): 1, (3, "male", "U13"): 2}

    for started, expected in ((1, {1: 1}), (3, {1: 1, 2: 2})):
        new = joined(staying, before, {(29, "male"): {"U13": started}}, {3: 10**9}, seed)
        assert Counter(r.club_id for r in new) == expected
    # Too few for the second: they go by chance, here to the largest.
    new = joined(staying, before, {(29, "male"): {"U13": 2}}, {3: 10**9}, seed)
    assert Counter(r.club_id for r in new) == {1: 1, 3: 1}


def test_a_club_that_had_no_team_is_not_helped_to_one():
    staying = [*players_of(1, [11] * 7), *players_of(3, [11] * 24, start=200)]
    new = joined(staying, {(3, "male", "U13"): 2}, {(29, "male"): {"U13": 1}}, {3: 10**9})

    assert [r.club_id for r in new] == [3]


def test_a_newcomer_takes_the_position_the_club_lacks():
    # Two for each position but the centre, and no centre.
    seniors = [
        r for start, position in enumerate(("PG", "SG", "SF", "PF"))
        for r in players_of(1, [22, 23], start=start * 10, position=position)
    ]
    places = {(29, "male"): {"Seniors": 1}}
    [new] = joined(seniors, {}, places, {1: 10**9})
    assert new.player.position == "C"

    # Two men of 18 and 19 play with them, as centres: the only point guard left is alone.
    young = players_of(1, [18, 19], start=50, position="C")
    [new] = joined([*seniors[1:], *young], {}, places, {1: 10**9})
    assert new.player.position == "PG"


def test_women_of_18_to_20_keep_a_team_of_seniors():
    staying = players_of(1, [25] * 7, "female")
    new = joined(staying, {(1, "female", "Seniors"): 1}, {(29, "female"): {"U21": 1}}, {3: 10**9})

    assert [(r.club_id, r.category) for r in new] == [(1, "Seniors")]


def test_men_of_18_to_20_keep_a_team_of_seniors_where_they_play_with_them():
    before = {(1, "male", "Seniors"): 1}
    places = {(29, "male"): {"U21": 1}}
    staying = [
        *players_of(1, [25] * 5, position="PG"), *players_of(1, [19] * 2, start=50, position="C"),
    ]
    [new] = joined(staying, before, places, {3: 10**9})
    assert new.club_id == 1
    # The position lacking among all those he plays with.
    assert new.player.position in {"SG", "SF", "PF"}

    # Seven of them already: an eighth would make a U21 team, and leave the seniors without him.
    staying = [*players_of(1, [25] * 8), *players_of(1, [19] * 7, start=50)]
    [new] = joined(staying, {(1, "male", "Seniors"): 2}, places, {3: 10**9})
    assert new.club_id == 3


def test_a_new_player_has_a_number_of_their_own_and_a_name_nobody_has_in_the_club():
    new = joined([], {}, {(29, "male"): {"U11": 60}, (56, "female"): {"U15": 20}})

    assert [r.player.id for r in new] == list(range(1001, 1081))
    assert len({(r.club_id, r.player.name) for r in new}) == 80
    assert {r.club_id for r in new[60:]} == {9}
    assert {r.category for r in new[:60]} == {"U11"}


def test_a_newcomer_never_has_the_name_of_a_player_who_stayed(monkeypatch):
    drawn = iter(["1 1", "1 1", "Nina Le Goff"])
    monkeypatch.setattr(players, "draw_name", lambda *_: next(drawn))
    [new] = joined(players_of(1, [11]), {}, {(29, "male"): {"U13": 1}}, {1: 10**9})

    assert new.player.name == "Nina Le Goff"


def test_the_others_are_a_year_older(monkeypatch):
    monkeypatch.setattr(newcomers, "STOPPING_SHARE", 0)
    before = players_of(1, [9, 10, 17, 40], season=2026)
    after, stopped = next_registrations(reversed(before), {}, COMMITTEE_OF, 4)

    assert stopped == 0
    assert [r.player for r in after] == [r.player for r in before]
    assert [(r.season, r.category) for r in after] == [
        (2027, "U11"), (2027, "U13"), (2027, "U21"), (2027, "Seniors"),
    ]


def test_as_many_start_as_stop_in_the_department(monkeypatch):
    monkeypatch.setattr(newcomers, "STOPPING_SHARE", 1)
    before = [*players_of(1, [9] * 30 + [22] * 10, season=2026), *players_of(9, [12] * 7, season=2026, start=50)]
    after, stopped = next_registrations(before, {}, COMMITTEE_OF, 100)

    assert stopped == len(after) == 47
    assert Counter((COMMITTEE_OF[r.club_id], r.category) for r in after) == {
        (29, "U11"): 30, (29, "Seniors"): 10, (56, "U13"): 7,
    }


@pytest.mark.parametrize(
    ("height", "gender", "before", "after", "expected"),
    [
        # In the middle of 130 to 150, then of 145 to 165.
        (140, "male", "U11", "U13", 155),
        (158, "female", "U18", "Seniors", 160),
        # Within a category, and from 18, nobody grows.
        (140, "male", "U11", "U11", 140),
        (190, "male", "U21", "Seniors", 190),
        # The usual heights start lower than this one: nobody shrinks.
        (155, "male", "U18", "U21", 155),
    ],
)
def test_a_height_follows_the_category(height, gender, before, after, expected):
    assert grown(height, gender, before, after) == expected
