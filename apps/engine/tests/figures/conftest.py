"""Three seasons in a row of 1,500 clubs shared unequally between departments, as the real ones
are, without a database: a season, its results drawn, then the next one made from them.

Or one season already written, when SEASON_DATABASE_URL names its database: `make check-season`.
"""

import os
import random
from statistics import mean

import pytest
import written as rows

from engine.season.championships import Championship
from engine.season.first_season import first_season
from engine.season.last_season import LastSeason, PastPool
from engine.season.next_season import next_season
from engine.season.pools import Entry
from engine.season.whole_season import Clubs
from engine.shared.players import level_of
from engine.shared.ranking import Result
from engine.shared.settings import FORFEIT_ODDS

# 45 departments, from 1 club to about 66, in 9 leagues.
COMMITTEE_OF = {club: int((club / 1501) ** 0.5 * 45) for club in range(1, 1501)}
LEAGUE_OF = {committee: committee % 9 for committee in range(45)}


def closed(season, last_player_id):
    """The season once played. The better players win more often, and some matches are forfeits."""
    chance = random.Random(f"results of {season.year}")
    level = {
        (team.group.category, team.group.gender, Entry(team.group.club_id, team.number)):
            mean(level_of(r.player.id) for r in team.players.values())
        for team in season.teams
    }
    championships, numbers = {}, iter(range(1, 10**6))
    for pool_id, (championship, pool, fixtures) in enumerate(season.calendar, start=1):
        number = {entry: next(numbers) for entry in pool}
        results = []
        for fixture in fixtures:
            home, away = fixture.home, fixture.away
            strengths = [level[championship.category, championship.gender, e] for e in (home, away)]
            results.append(Result(number[home], number[away], *_score(chance, *strengths, championship)))
        past = PastPool(pool_id, {n: entry for entry, n in number.items()}, results)
        championships.setdefault(id(championship), (championship, []))[1].append(past)
    registrations = [r for team in season.teams for r in team.players.values()] + season.without_team
    by_division = sorted(championships.values(), key=lambda found: found[0].division)
    return LastSeason(
        season.year, Clubs(COMMITTEE_OF, LEAGUE_OF), registrations, by_division, last_player_id
    )


def _score(chance, home_level, away_level, championship: Championship):
    level = "national"
    if championship.committee_id is not None:
        level = "departmental"
    elif championship.league_id is not None:
        level = "regional"
    if chance.random() < FORFEIT_ODDS[level]:
        return *chance.choice([(20, 0), (0, 20)]), "forfeit"
    home, away = (max(20, round(chance.gauss(62 * level, 10))) for level in (home_level, away_level))
    return home + (home == away), away, "finished"


@pytest.fixture(scope="session")
def written():
    """The clubs and the season of the database SEASON_DATABASE_URL names, or None."""
    address = os.environ.get("SEASON_DATABASE_URL")
    return rows.read(address) if address else None


@pytest.fixture(scope="session")
def seasons(written):
    """Each season, with the one it was made from. Only the one written, if a database is named."""
    if written:
        return [(None, written[1])]
    made = [(None, first_season(Clubs(COMMITTEE_OF, LEAGUE_OF), 2026))]
    last_player_id = 0
    for _ in range(2):
        _, season = made[-1]
        players = [r.player.id for team in season.teams for r in team.players.values()]
        players += [r.player.id for r in season.without_team]
        last_player_id = max(last_player_id, *players)
        last = closed(season, last_player_id)
        made.append((last, next_season(last)))
    return made
