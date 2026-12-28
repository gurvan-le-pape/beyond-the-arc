"""How one club shares its players out, and where those left over go, on examples made by hand."""

from collections import Counter
from datetime import date

import pytest

from engine.season.players import Player, Registration
from engine.season.teams import make_teams, team_sizes
from engine.shared.players import level_of

SEASON = 2026
# The clubs 1 to 4 are in one department, 9 in another.
COMMITTEE_OF = {1: 10, 2: 10, 3: 10, 4: 10, 9: 90}
POSITIONS = ["PG", "SG", "SF", "PF", "C"]


class Club:
    """Players numbered one after the other, whatever their club."""

    def __init__(self):
        self.registrations = []

    def add(self, club_id, positions, *, age=30, gender="male", name=None):
        added = []
        for position in positions:
            number = len(self.registrations) + 1
            player = Player(number, name or f"Player {number}", gender, date(SEASON - age, 5, 1), position)
            # A category that make_teams must work out again.
            added.append(Registration(player, SEASON, club_id, "Seniors", 180))
            self.registrations.append(added[-1])
        return [registration.player.id for registration in added]

    def make_teams(self):
        return make_teams(self.registrations, COMMITTEE_OF, SEASON)


@pytest.fixture
def clubs():
    return Club()


def ids(registrations):
    return {registration.player.id for registration in registrations}


def squads(teams):
    return {
        (team.group.club_id, team.group.category, team.number): ids(team.players.values()) for team in teams
    }


@pytest.mark.parametrize(
    ("players", "sizes"),
    [
        (0, []), (7, []), (8, [8]), (12, [12]), (13, [12]), (15, [12]), (16, [8, 8]), (19, [11, 8]),
        (20, [12, 8]), (23, [12, 11]), (24, [12, 12]), (25, [9, 8, 8]), (31, [12, 11, 8]), (36, [12, 12, 12]),
    ],
)
def test_everybody_is_in_a_team_where_8_to_12_allow_it(players, sizes):
    assert team_sizes(players) == sizes


def test_the_first_team_has_the_best_of_each_position(clubs):
    clubs.add(1, ["PG"] * 3 + ["SG"] * 4 + ["SF"] * 4 + ["PF"] * 4 + ["C"] * 4)

    teams, without_team = clubs.make_teams()

    assert without_team == []
    first, second = (team.players.values() for team in teams)
    assert (len(first), len(second)) == (11, 8)
    for position in POSITIONS:
        worst = min(level_of(r.player.id) for r in first if r.player.position == position)
        assert worst > max(level_of(r.player.id) for r in second if r.player.position == position)


def test_a_position_held_by_two_is_shared_between_two_teams(clubs):
    centres = clubs.add(1, ["C"] * 2)
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 5)

    teams, _ = clubs.make_teams()

    assert [len(ids(team.players.values()) & set(centres)) for team in teams] == [1, 1]


def test_the_only_centre_is_in_the_first_team_however_weak(clubs):
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 5)
    levels = {number: level_of(number) for number in range(21, 60)}
    weak = min(levels, key=levels.get)
    clubs.add(1, ["PG"] * (weak - 21))
    [centre] = clubs.add(1, ["C"])

    teams, _ = clubs.make_teams()

    assert centre in squads(teams)[1, "Seniors", 1]


def test_men_of_18_to_20_play_with_the_seniors_where_they_are_fewer_than_eight(clubs):
    young = clubs.add(1, POSITIONS + ["PG", "SG"], age=19)
    men = clubs.add(1, ["PG"])
    eight = clubs.add(2, POSITIONS + ["PG", "SG", "SF"], age=19)

    teams, without_team = clubs.make_teams()

    assert without_team == []
    assert squads(teams) == {(1, "Seniors", 1): {*young, *men}, (2, "U21", 1): set(eight)}
    # The registration says the same as the team, or the database refuses it.
    assert {(r.category, r.club_id) for team in teams for r in team.players.values()} == {
        ("Seniors", 1), ("U21", 2),
    }


def test_a_player_without_a_team_goes_to_a_club_of_the_department_short_of_the_position(clubs):
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 2 + ["C"] * 2)
    clubs.add(2, ["PG", "SG", "SF", "PF"] * 2 + ["PG"])
    clubs.add(9, ["PG", "SG", "SF", "PF"] * 2)
    [centre] = clubs.add(3, ["C"])

    teams, without_team = clubs.make_teams()

    assert without_team == []
    assert centre in squads(teams)[2, "Seniors", 1]
    [moved] = [r for team in teams for r in team.players.values() if r.player.id == centre]
    assert moved.club_id == 2


def test_a_club_is_short_of_a_position_by_its_share_of_the_players(clubs):
    # 2 centres in 20 are fewer than 1 in 8.
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 4 + ["PG", "SG"] + ["C"] * 2)
    clubs.add(2, ["PG", "SG", "SF", "PF"] + ["PG", "SG", "SF"] + ["C"])
    [centre] = clubs.add(3, ["C"])

    teams, _ = clubs.make_teams()

    assert [r.club_id for team in teams for r in team.players.values() if r.player.id == centre] == [1]


def test_two_centres_go_to_the_two_clubs_without_one(clubs):
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 2)
    clubs.add(2, ["PG", "SG", "SF", "PF"] * 2)
    clubs.add(3, ["C"])
    clubs.add(4, ["C"])

    teams, _ = clubs.make_teams()

    assert [len(team.players) for team in teams] == [9, 9]


def test_nobody_leaves_the_department_nor_joins_a_full_team(clubs):
    clubs.add(1, POSITIONS * 2 + ["PG", "SG"])
    clubs.add(9, POSITIONS * 2)
    alone = clubs.add(2, ["C"])
    another_group = clubs.add(3, ["C"], gender="female")

    _, without_team = clubs.make_teams()

    assert ids(without_team) == {*alone, *another_group}
    assert {r.club_id for r in without_team} == {2, 3}


def test_a_team_of_ten_or_more_has_two_of_each_position(clubs):
    # The five best guards would leave one centre in the first team.
    clubs.add(1, ["PG"] * 12 + ["SG", "SF", "PF", "C"] * 3)

    teams, _ = clubs.make_teams()

    first = Counter(r.player.position for r in teams[0].players.values())
    assert len(teams[0].players) == 12
    assert [first[position] for position in POSITIONS] == [4, 2, 2, 2, 2]


def test_the_best_of_those_without_a_team_choose_first(clubs):
    # Each alone in a club, with one place for the three. The best is neither first nor last.
    alone = [player for club_id in (2, 3, 4) for player in clubs.add(club_id, ["PG"])]
    clubs.add(1, POSITIONS * 2 + ["PG"])
    assert max(alone, key=level_of) == alone[1]

    _, without_team = clubs.make_teams()

    assert ids(without_team) == {alone[0], alone[2]}


def test_no_number_of_a_club_is_favoured_between_two_as_short_of_a_position(clubs):
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 2)
    clubs.add(2, ["PG", "SG", "SF", "PF"] * 2)
    [centre] = clubs.add(3, ["C"])

    chosen = Counter()
    for season in range(2026, 2126):
        teams, _ = make_teams(clubs.registrations, COMMITTEE_OF, season)
        chosen.update(club_id for (club_id, _, _), squad in squads(teams).items() if centre in squad)

    assert set(chosen) == {1, 2}
    assert min(chosen.values()) > 30


def test_a_man_of_18_to_20_is_no_senior_in_a_club_that_has_a_u21_team(clubs):
    clubs.add(1, POSITIONS * 2 + ["PG", "SG"], age=19)
    clubs.add(1, POSITIONS * 2)
    alone = clubs.add(2, ["C"], age=20)

    _, without_team = clubs.make_teams()

    assert ids(without_team) == set(alone)


def test_a_man_of_18_to_20_joins_a_u21_team_before_seniors(clubs):
    clubs.add(1, POSITIONS * 2, age=19)
    clubs.add(3, ["PG", "SG", "SF", "PF"] * 2)
    [alone] = clubs.add(2, ["C"], age=20)

    teams, _ = clubs.make_teams()

    assert alone in squads(teams)[1, "U21", 1]


def test_nobody_joins_a_club_where_someone_has_the_same_name(clubs):
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 2)
    # A girl of the club, in another team.
    clubs.add(1, ["PG"], gender="female", age=9, name="Camille Martin")
    clubs.add(2, ["C"], name="Camille Martin")

    _, without_team = clubs.make_teams()

    assert "Camille Martin" in [r.player.name for r in without_team if r.club_id == 2]


def test_two_players_of_the_same_name_do_not_join_the_same_club(clubs):
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 2)
    clubs.add(2, ["C"], name="Camille Martin")
    clubs.add(3, ["C"], name="Camille Martin")

    teams, without_team = clubs.make_teams()

    assert len(teams[0].players) == 9
    assert [r.player.name for r in without_team] == ["Camille Martin"]


def test_a_name_is_free_again_once_its_player_has_left(clubs):
    # A girl and a woman of the same name. The best chooses first, and leaves the club that
    # the other then joins.
    clubs.add(9, ["PG"] * 8)
    first, second = sorted((9, 10), key=level_of, reverse=True)
    ages = {first: 30, second: 10}
    homes = {first: 1, second: 2}
    for number in (9, 10):
        clubs.add(homes[number], ["C"], gender="female", age=ages[number], name="Camille Martin")
    clubs.add(3, ["PG", "SG", "SF", "PF"] * 2, gender="female")
    clubs.add(1, ["PG", "SG", "SF", "PF"] * 2, gender="female", age=10)

    teams, _ = clubs.make_teams()

    moved = {r.player.id: r.club_id for team in teams for r in team.players.values() if r.player.id in ages}
    assert moved == {first: 3, second: 1}


def test_no_players_make_no_teams(clubs):
    assert clubs.make_teams() == ([], [])
