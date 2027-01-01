"""Who starts the first season where, and the places up and down, on examples made by hand."""

from collections import Counter
from datetime import date

import pytest

from engine.season import first_draw
from engine.season.championships import Ladder, Places, championships_of
from engine.season.first_draw import first_ladders
from engine.season.players import Player, Registration
from engine.season.pools import Entry
from engine.season.teams import Group, Team

# Alsace is the committee 67 of the league 44, Côtes-d'Armor, Finistère and Morbihan 22, 29 and 56 of the league 53.
LEAGUE_OF = {67: 44, 29: 53, 56: 53, 22: 53}


def squad(numbers):
    """Players of these numbers, by shirt."""
    return {
        shirt: Registration(Player(number, "A B", "female", date(2000, 1, 1), "PG"), 2026, 1, "Seniors", 180)
        for shirt, number in enumerate(numbers, start=4)
    }


def first_season(teams_of, category="U13", *, national=True, season=2026):
    """`teams_of`: for each committee, how many teams each of its clubs has."""
    committee_of, teams = {}, []
    for committee, clubs in teams_of.items():
        for place, entered in enumerate(clubs, start=1):
            club = committee * 1000 + place
            committee_of[club] = committee
            teams += [Team(Group(club, "female", category), n, squad([club])) for n in range(1, entered + 1)]
    ladders, left_out = first_ladders(teams, committee_of, LEAGUE_OF, season, national=national)
    return ladders, left_out, committee_of


def members(divisions):
    return {entry for division in divisions for pool in division for entry in pool}


def test_one_first_team_in_five_starts_in_the_region():
    [ladder], left_out, _ = first_season({29: [2] * 20, 56: [1] * 21})

    region = members(ladder.regional[53])
    # A fifth of 40, and of 21, rounded up.
    assert Counter(entry.club_id // 1000 for entry in region) == {29: 8, 56: 5}
    assert {entry.number for entry in region} == {1}
    assert (len(members(ladder.departmental[29])), len(members(ladder.departmental[56]))) == (32, 16)
    assert left_out == []


def test_a_department_of_fewer_than_eight_teams_plays_in_its_region():
    [ladder], left_out, _ = first_season({29: [1] * 40, 56: [2, 2, 1, 1, 1]})

    assert 56 not in ladder.departmental
    assert {e for e in members(ladder.regional[53]) if e.club_id // 1000 == 56} == {
        Entry(56001, 1), Entry(56001, 2), Entry(56002, 1), Entry(56002, 2),
        Entry(56003, 1), Entry(56004, 1), Entry(56005, 1),
    }
    assert left_out == []


def test_a_department_of_eight_keeps_its_championship():
    [ladder], _, _ = first_season({29: [1] * 40, 56: [1] * 9})

    assert len(members(ladder.departmental[56])) == 8
    assert len(members(ladder.regional[53])) == 9


def test_no_region_is_made_for_fewer_than_eight_who_can_all_play_at_home():
    [ladder], left_out, _ = first_season({29: [1] * 20, 56: [1] * 10})

    assert ladder.regional == {}
    assert (len(members(ladder.departmental[29])), len(members(ladder.departmental[56]))) == (20, 10)
    assert left_out == []


def test_more_teams_join_a_region_too_small_for_those_who_must_play_there():
    [ladder], left_out, _ = first_season({29: [1] * 15, 56: [1] * 3})

    assert (len(members(ladder.regional[53])), len(members(ladder.departmental[29]))) == (8, 10)
    assert left_out == []


def test_a_whole_department_joins_when_it_has_no_team_to_spare():
    [ladder], left_out, _ = first_season({29: [1] * 8, 56: [1] * 6})

    assert (len(members(ladder.regional[53])), ladder.departmental) == (14, {})
    assert left_out == []


def test_the_department_that_joins_whole_is_the_smallest():
    [ladder], left_out, _ = first_season({22: [1] * 9, 29: [1] * 8, 56: [1] * 3})

    assert (len(members(ladder.regional[53])), len(members(ladder.departmental[22]))) == (12, 8)
    assert left_out == []


def test_second_teams_start_below_every_first_team():
    [ladder], _, _ = first_season({29: [2] * 30})

    numbers = [{e.number for pool in division for e in pool} for division in ladder.departmental[29]]
    assert numbers == [{1}, {1, 2}, {2}]


def test_a_league_with_seven_teams_in_all_leaves_them_out():
    [ladder], left_out, _ = first_season({67: [1] * 7})

    assert (ladder.regional, ladder.departmental) == ({}, {})
    assert left_out == [("U13", "female", Entry(67000 + place, 1)) for place in range(1, 8)]


def test_seniors_have_a_national_level_of_first_teams_from_every_league():
    [ladder], _, _ = first_season({67: [2] * 40, 29: [2] * 40}, "Seniors")

    assert [[len(pool) for pool in division] for division in ladder.national] == [[10], [10, 10]]
    national = members(ladder.national)
    assert len(national) == 30
    assert {entry.number for entry in national} == {1}
    assert {entry.club_id // 1000 for entry in national} == {67, 29}
    others = members(d for of in (ladder.regional, ladder.departmental) for ds in of.values() for d in ds)
    assert not national & others
    assert len(national | others) == 160


def national_clubs(monkeypatch, squads, season=2026):
    """The clubs in National 1, then in National 2. A player's level is their number here."""
    monkeypatch.setattr(first_draw, "level_of", float)
    teams = [Team(Group(club, "female", "Seniors"), n, squad(s)) for (club, n), s in squads.items()]
    [ladder], _ = first_ladders(teams, {club: 67 for club, _ in squads}, LEAGUE_OF, season)
    return [{entry.club_id for entry in members([division])} for division in ladder.national]


def test_the_strongest_first_teams_are_national_and_the_ten_best_in_national_1(monkeypatch):
    # Clubs 1 to 40, each with eight players of its own number.
    squads = {(club, 1): [club] * 8 for club in range(1, 41)}

    assert national_clubs(monkeypatch, squads) == [set(range(31, 41)), set(range(11, 31))]


def test_a_team_is_as_strong_as_its_players_on_average(monkeypatch):
    squads = {(club, 1): [club] * 8 for club in range(1, 41)}
    # One star among the weakest, 9.25 on average, and twelve players where the others have eight.
    squads[41, 1] = [67, *[1] * 7]
    squads[42, 1] = [10] * 12
    # A second team stays out, however strong.
    squads[1, 2] = [99] * 8

    assert national_clubs(monkeypatch, squads) == [set(range(31, 41)), set(range(11, 31))]


def test_the_national_level_needs_thirty_first_teams_unless_it_is_left_aside():
    with pytest.raises(ValueError, match="29 first teams for 30 national places"):
        first_season({67: [1] * 29}, "Seniors")

    [ladder], _, _ = first_season({67: [1] * 29}, "Seniors", national=False)
    assert ladder.national == []


@pytest.mark.parametrize("category", ["U13", "Seniors"])
@pytest.mark.parametrize("player", [lambda club: club, lambda club: 1], ids=["each its level", "all level"])
def test_the_order_teams_come_in_changes_nothing(category, player):
    committee_of = {club: 67 for club in range(1, 61)}
    teams = [
        Team(Group(club, "male", category), n, squad([player(club)])) for club in committee_of for n in (1, 2)
    ]

    # Each time a generator, which can be read only once.
    assert first_ladders(iter(teams), committee_of, LEAGUE_OF, 2026) == first_ladders(
        reversed(teams), committee_of, LEAGUE_OF, 2026
    )


# -- a draw favours nobody

SEASONS = range(2026, 2126)


def test_between_teams_as_strong_who_is_national_is_drawn(monkeypatch):
    squads = {(club, 1): [1] * 8 for club in range(1, 41)}
    seasons = [national_clubs(monkeypatch, squads, season=s) for s in SEASONS]

    assert set.union(*(first for first, _ in seasons)) == set(range(1, 41))


def test_who_starts_in_the_region_is_drawn():
    for department in (29, 56):
        regions = [members(first_season({29: [1] * 20, 56: [1] * 20}, season=s)[0][0].regional[53]) for s in SEASONS]
        assert {e.club_id % 1000 for region in regions for e in region if e.club_id // 1000 == department} == set(
            range(1, 21)
        )


def test_who_starts_in_the_first_division_is_drawn():
    tops = [first_season({29: [1] * 20}, season=s)[0][0].departmental[29][0] for s in SEASONS]

    assert {entry.club_id % 1000 for top in tops for entry in members([top])} == set(range(1, 21))


def test_the_department_that_sends_one_more_is_drawn():
    ladders = [first_season({22: [1] * 12, 29: [1] * 12, 56: [1]}, season=s)[0][0] for s in SEASONS]

    assert {len(members(ladder.departmental[22])) for ladder in ladders} == {8, 9}


def test_the_department_that_joins_whole_is_drawn_among_the_smallest():
    ladders = [first_season({22: [1] * 8, 29: [1] * 8, 56: [1]}, season=s)[0][0] for s in SEASONS]

    assert {tuple(ladder.departmental) for ladder in ladders} == {(22,), (29,)}


def test_another_category_has_another_draw():
    first, second = (first_season({29: [1] * 20}, category)[0][0] for category in ("U13", "U15"))

    assert first.departmental != second.departmental


# -- the places up and down


def pools(number, committee=67):
    return [[Entry(committee * 1000 + pool, 1)] for pool in range(number)]


def places(ladder, *, committees=(67,)):
    committee_of = {committee * 1000 + pool: committee for committee in committees for pool in range(20)}
    league_of = dict.fromkeys(committees, 44)
    return [(c.up, c.down) for c in championships_of(ladder, committee_of, league_of)]


NONE = Places()


@pytest.mark.parametrize(
    ("upper", "lower", "down", "up"),
    [
        (1, 1, Places(1), Places(1)),
        # Both winners go up: the only pool above loses its last two.
        (1, 2, Places(2), Places(1)),
        (2, 4, Places(2), Places(1)),
        (4, 4, Places(1), Places(1)),
        # A single pool under four sends its first four up.
        (4, 1, Places(1), Places(4)),
        (2, 3, Places(1, 1, 2), Places(1)),
        (4, 3, Places(1), Places(1, 1, 3)),
        # Two places at most for each pool above.
        (1, 3, Places(2), Places(0, 2, 3)),
    ],
)
def test_the_places_between_two_divisions(upper, lower, down, up):
    ladder = Ladder("U13", "male", departmental={67: [pools(upper), pools(lower)]})

    assert places(ladder) == [(NONE, down), (up, NONE)]


def test_departmental_champions_go_up_three_at_most_for_each_regional_pool():
    committees = range(1, 5)
    ladder = Ladder(
        "U13", "male", regional={44: [pools(1, 1)]}, departmental={c: [pools(1, c)] for c in committees}
    )

    regional, *departmental = places(ladder, committees=committees)

    assert regional == (NONE, Places(3))
    assert departmental == [(Places(0, 3, 4), NONE)] * 4


def test_departmental_champions_go_up_to_the_last_regional_division():
    region = [pools(1, 1), [[Entry(1005, 1)], [Entry(1006, 1)]]]
    ladder = Ladder(
        "U13", "male", regional={44: region}, departmental={c: [pools(1, c)] for c in range(1, 6)}
    )

    first, second, *departmental = places(ladder, committees=range(1, 6))

    # Five champions for six places: all go up, and two pools share the five down.
    assert (first, second) == ((NONE, Places(2)), (Places(1), Places(2, 1, 2)))
    assert departmental == [(Places(1), NONE)] * 5


def test_nobody_goes_down_from_a_national_level_without_regions():
    ladder = Ladder("Seniors", "male", national=[pools(1), pools(2)])

    assert places(ladder) == [(NONE, Places(2)), (Places(1), NONE)]


def test_national_2_takes_four_regional_champions():
    ladder = Ladder("Seniors", "male", national=[pools(1), pools(2)], regional={44: [pools(5)]})

    assert places(ladder) == [
        (NONE, Places(2)), (Places(1), Places(2)), (Places(0, 4, 5), NONE),
    ]


def test_nothing_goes_up_from_a_department_without_a_region():
    assert places(Ladder("U13", "male", departmental={67: [pools(1)]})) == [(NONE, NONE)]


# -- a club plays at home


@pytest.mark.parametrize(
    "organiser", [{"regional": {44: [[[Entry(29001, 1)]]]}}, {"departmental": {67: [[[Entry(29001, 1)]]]}}]
)
def test_a_breton_club_is_refused_in_alsace(organiser):
    ladder = Ladder("U13", "male", **organiser)

    with pytest.raises(ValueError, match="Club 29001, of committee 29, is not of the organiser"):
        championships_of(ladder, {29001: 29}, LEAGUE_OF)


def test_a_club_is_accepted_in_its_department_its_region_and_the_country():
    pool = [[[Entry(29001, 1)]]]
    ladder = Ladder("U13", "male", national=pool, regional={53: pool}, departmental={29: pool})

    organisers = [(c.league_id, c.committee_id) for c in championships_of(ladder, {29001: 29}, LEAGUE_OF)]
    assert organisers == [(None, None), (53, None), (None, 29)]
