"""The first season, whole, before anything is written."""

from collections.abc import Mapping
from dataclasses import dataclass

from engine.season.calendar import Fixture, fixtures_of
from engine.season.championships import Championship, championships_of
from engine.season.first_draw import first_ladders
from engine.season.players import Registration, first_registrations
from engine.season.pools import Pool
from engine.season.teams import Team, make_teams


@dataclass(frozen=True, slots=True)
class Clubs:
    """The clubs a season is made for, and where each one is."""

    # A club's committee, then a committee's league.
    committee_of: Mapping[int, int]
    league_of: Mapping[int, int]


@dataclass(frozen=True, slots=True)
class Season:
    year: int
    # A championship's pools follow one another.
    calendar: list[tuple[Championship, Pool, list[Fixture]]]
    # Those that play. The players of the others are among `without_team`.
    teams: list[Team]
    without_team: list[Registration]


def first_season(clubs: Clubs, year: int, *, national: bool = True) -> Season:
    """The same clubs and year give the same season, so that a trial shows what the real
    command then writes."""
    registrations = first_registrations(clubs.committee_of, year)
    made, without_team = make_teams(registrations, clubs.committee_of, year)
    ladders, left_out = first_ladders(
        made, clubs.committee_of, clubs.league_of, year, national=national
    )
    championships = [
        championship
        for ladder in ladders
        for championship in championships_of(ladder, clubs.committee_of, clubs.league_of)
    ]
    homeless = {(category, gender, *entry) for category, gender, entry in left_out}
    teams = []
    for team in made:
        group = team.group
        if (group.category, group.gender, group.club_id, team.number) in homeless:
            without_team += team.players.values()
        else:
            teams.append(team)
    return Season(year, fixtures_of(championships, year), teams, without_team)
