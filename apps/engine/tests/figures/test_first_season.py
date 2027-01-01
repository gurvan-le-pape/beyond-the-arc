"""What must be true of a whole first season, whatever was drawn, read on one of 1,500 clubs."""

from collections import Counter, defaultdict
from statistics import mean

import pytest

from engine.season.players import first_registrations
from engine.season.teams import make_teams
from engine.shared.ages import category_of
from engine.shared.players import POSITIONS, level_of

SEASON = 2026
# In 40 departments.
COMMITTEE_OF = {club: club % 40 for club in range(1, 1501)}


def places(players):
    """How many of them teams of 8 to 12 can hold: worked out here, not by the program."""
    return max(min(players, 12 * teams) for teams in range(players // 8 + 1))


@pytest.fixture(scope="module")
def committee_of(written):
    return written[0].committee_of if written else COMMITTEE_OF


@pytest.fixture(scope="module")
def year(written):
    return written[1].year if written else SEASON


@pytest.fixture(scope="module")
def registrations(committee_of, year):
    """Every player before the teams are made, which no row tells."""
    return first_registrations(committee_of, year)


@pytest.fixture(scope="module")
def season(written, registrations, committee_of, year):
    if written:
        return written[1].teams, written[1].without_team
    return make_teams(registrations, committee_of, year)


@pytest.fixture(scope="module")
def teams(season):
    return season[0]


@pytest.fixture(scope="module")
def without_team(season):
    return season[1]


@pytest.fixture(scope="module")
def players_of(teams):
    """The squads of each group, the first team first."""
    squads = defaultdict(list)
    for team in sorted(teams, key=lambda team: team.number):
        squads[team.group].append(list(team.players.values()))
    return squads


def test_a_team_has_8_to_12_players(teams):
    sizes = Counter(len(team.players) for team in teams)

    assert set(sizes) == {8, 9, 10, 11, 12}


def test_every_player_is_there_once(registrations, teams, without_team):
    after = [r for team in teams for r in team.players.values()] + without_team

    assert sorted(r.player.id for r in after) == [r.player.id for r in registrations]


def test_everybody_who_can_have_a_team_has_one(registrations, players_of, without_team, written, committee_of, year):
    assert [places(players) for players in (7, 8, 12, 13, 15, 16, 19)] == [0, 8, 12, 12, 12, 16, 19]
    alone = Counter((r.club_id, r.player.gender, r.category) for r in without_team)
    if written:
        # A team no championship could take is not written, and its players have none:
        # test_every_championship.py says when that may be.
        alone = Counter({group: left for group, left in alone.items() if left < 8})
    names = {(r.club_id, r.player.name) for r in registrations}
    names |= {(r.club_id, r.player.name) for squads in players_of.values() for s in squads for r in s}
    room = defaultdict(list)
    for group, squads in players_of.items():
        seated = sum(map(len, squads))
        # At home, nobody is left out by another way of sharing.
        total = seated + alone[group.club_id, group.gender, group.category]
        assert places(total) == seated
        if seated < 12 * len(squads):
            room[committee_of[group.club_id], group.gender, group.category].append(group.club_id)
    for (_, gender, category), left in alone.items():
        assert left < 8, (gender, category)
    # Nor elsewhere in the department, unless someone there had the same name, or a man of 18
    # to 20 would be a senior in a club that has a U21 team.
    with_u21 = {group.club_id for group in players_of if group.category == "U21"}
    for r in without_team:
        is_young = year - r.player.birth_date.year <= 20 and r.category == "Seniors" and r.player.gender == "male"
        for club_id in room[committee_of[r.club_id], r.player.gender, r.category]:
            assert (club_id, r.player.name) in names or (is_young and club_id in with_u21)

    # A few committees may have more: small departments leave fewer places to go.
    assert written or 0 < len(without_team) < 0.05 * sum(len(s) for squads in players_of.values() for s in squads)


def test_a_player_is_in_a_team_of_the_club_and_category_of_the_registration(teams, year):
    with_u21 = {team.group.club_id for team in teams if team.group.category == "U21"}
    for team in teams:
        for r in team.players.values():
            assert (r.club_id, r.player.gender, r.category) == (
                team.group.club_id, team.group.gender, team.group.category,
            )
            by_age = category_of(r.player.birth_date.year, r.player.gender, year)
            if by_age == "U21" and r.club_id not in with_u21:
                by_age = "Seniors"
            assert r.category == by_age


def test_only_those_without_a_team_at_home_change_club(registrations, teams, committee_of, year):
    home = {r.player.id: r.club_id for r in registrations}
    at_home = Counter()
    for r in registrations:
        at_home[r.club_id, r.player.gender, category_of(r.player.birth_date.year, r.player.gender, year)] += 1
    moved = Counter()
    for team in teams:
        for r in team.players.values():
            if home[r.player.id] != r.club_id:
                assert committee_of[home[r.player.id]] == committee_of[r.club_id]
                by_age = category_of(r.player.birth_date.year, r.player.gender, year)
                moved[home[r.player.id], r.player.gender, by_age] += 1

    assert moved
    for (club_id, gender, category), leavers in moved.items():
        players = at_home[club_id, gender, category]
        if gender == "male" and category in ("U21", "Seniors") and at_home[club_id, "male", "U21"] < 8:
            players = at_home[club_id, "male", "U21"] + at_home[club_id, "male", "Seniors"]
        assert leavers <= players - places(players)


def test_every_position_is_covered_when_the_club_can(players_of):
    for squads in players_of.values():
        held = Counter(r.player.position for squad in squads for r in squad)
        for squad in squads:
            for position in POSITIONS:
                if held[position] >= len(squads):
                    assert position in {r.player.position for r in squad}


def test_the_best_are_in_the_first_team(players_of):
    for squads in players_of.values():
        for position in POSITIONS:
            levels = [[level_of(r.player.id) for r in squad if r.player.position == position] for squad in squads]
            levels = [of_team for of_team in levels if of_team]
            for better, worse in zip(levels, levels[1:], strict=False):
                assert min(better) > max(worse)
    several = [squads for squads in players_of.values() if len(squads) > 1]
    first, second = (mean(level_of(r.player.id) for s in several for r in s[n]) for n in (0, 1))
    assert first > second + 0.1


def test_teams_are_numbered_from_1(teams):
    numbers = defaultdict(list)
    for team in teams:
        numbers[team.group].append(team.number)

    assert all(sorted(of_group) == list(range(1, len(of_group) + 1)) for of_group in numbers.values())


def test_shirts_are_those_of_a_set_of_twelve(teams, written):
    assert {shirt for team in teams for shirt in team.players} == set(range(4, 16))
    # Not always the same numbers for the smaller teams, when there are enough of them.
    assert written or len({frozenset(team.players) for team in teams if len(team.players) == 8}) > 50


def test_nobody_shares_a_name_in_a_club_after_the_moves(teams, without_team):
    after = [r for team in teams for r in team.players.values()] + without_team
    names = Counter((r.club_id, r.player.name) for r in after)

    assert names.most_common(1)[0][1] == 1


def test_the_same_players_make_the_same_teams(registrations, committee_of, year):
    teams = make_teams(registrations, committee_of, year)

    assert make_teams(reversed(registrations), committee_of, year) == teams
