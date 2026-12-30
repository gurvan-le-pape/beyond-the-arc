"""A season, whole, before anything is written: what the first one and those after it share."""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field

from engine.season.calendar import Fixture, fixtures_of
from engine.season.championships import Championship, Ladder, championships_of
from engine.season.players import Registration
from engine.season.pools import Entry, Pool
from engine.season.teams import Team
from engine.shared.ranking import Tie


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
    # What only a season made from another one has: how its ties were ended, why a team is not
    # where its place said, by category, gender and team, and what the summer counted.
    ties: list[Tie] = field(default_factory=list)
    reasons: Mapping[tuple[str, str, Entry], str] = field(default_factory=dict)
    counts: Mapping[str, int] = field(default_factory=dict)


def calendar_of(
    ladders: Iterable[Ladder], clubs: Clubs, year: int
) -> list[tuple[Championship, Pool, list[Fixture]]]:
    championships = [
        championship
        for ladder in ladders
        for championship in championships_of(ladder, clubs.committee_of, clubs.league_of)
    ]
    return fixtures_of(championships, year)


def those_that_play(
    teams: Iterable[Team], left_out: Iterable[tuple[str, str, Entry]]
) -> tuple[list[Team], list[Registration]]:
    """The teams a championship takes, and the players of the others."""
    homeless = set(left_out)
    playing, players = [], []
    for team in teams:
        group = team.group
        if (group.category, group.gender, Entry(group.club_id, team.number)) in homeless:
            players += team.players.values()
        else:
            playing.append(team)
    return playing, players


def entries_of(teams: Iterable[Team]) -> dict[tuple[str, str], list[Entry]]:
    """The teams of each category and gender."""
    entries = defaultdict(list)
    for team in teams:
        group = team.group
        entries[group.category, group.gender].append(Entry(group.club_id, team.number))
    return entries
