"""The matches of a season: who meets whom, where and when."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from itertools import count
from zoneinfo import ZoneInfo

from engine.season.championships import Championship
from engine.season.pools import Entry, Pool
from engine.shared.settings import FIRST_WEEK, TIP_OFFS, WEEKENDS, WINTER_BREAK

PARIS = ZoneInfo("Europe/Paris")


@dataclass(frozen=True, slots=True)
class Fixture:
    # From 1. A team plays once in each, or rests if its pool has an odd number of teams.
    round: int
    starts_at: datetime
    home: Entry
    away: Entry


def fixtures_of(
    championships: Iterable[Championship], season: int
) -> list[tuple[Championship, Pool, list[Fixture]]]:
    """Every pool of the season, in the order given, with its matches."""
    weeks = playing_weeks(season)
    pools_before = count()
    calendar = []
    for number, championship in enumerate(championships):
        tip_offs = TIP_OFFS[championship.category]
        for pool in championship.pools:
            day, hour, minute = tip_offs[next(pools_before) % len(tip_offs)]
            rounds = rounds_of(pool)
            # One championship in two rests in other weeks, so that fewer play at once.
            mondays = _spread(weeks, len(rounds), late=number % 2 == 1)
            fixtures = [
                Fixture(place, _at(monday, day, hour, minute), home, away)
                for place, (monday, matches) in enumerate(zip(mondays, rounds, strict=True), start=1)
                for home, away in matches
            ]
            calendar.append((championship, pool, fixtures))
    return calendar


def playing_weeks(season: int) -> list[date]:
    """The Mondays of the weeks with matches."""
    first = date.fromisocalendar(season, FIRST_WEEK, 1)
    start, end = date(season, *WINTER_BREAK[0]), date(season + 1, *WINTER_BREAK[1])
    mondays = [first + timedelta(weeks=week) for week in range(WEEKENDS)]
    return [monday for monday in mondays if not start <= monday + timedelta(days=5) <= end]


def rounds_of(pool: Pool) -> list[list[tuple[Entry, Entry]]]:
    """Everybody at home to everybody else once, by round: a first leg, then the same matches
    in the same order at the other's.

    The first team stays in place and the others turn around it. Each match is home and away
    in turn, by its place in the round, and so is the first team's, round after round.
    """
    teams = [None, *pool] if len(pool) % 2 else list(pool)
    pairs = len(teams) // 2
    first_leg = []
    for number in range(len(teams) - 1):
        matches = []
        for place in range(pairs):
            home, away = teams[place], teams[-1 - place]
            if home is None:
                continue
            if (number if place == 0 else place) % 2:
                home, away = away, home
            matches.append((home, away))
        first_leg.append(matches)
        teams = [teams[0], teams[-1], *teams[1:-1]]
    return first_leg + [[(away, home) for home, away in matches] for matches in first_leg]


def _spread(weeks: list[date], rounds: int, *, late: bool) -> list[date]:
    """A week for each round, as far apart as the season allows, two weeks at most. When they
    do not fall on whole weeks, `late` takes the next one instead of the one before."""
    if rounds > len(weeks):
        raise ValueError(f"{rounds} rounds do not fit in {len(weeks)} weekends.")
    gaps = rounds - 1
    span = min(2 * gaps, len(weeks) - 1)
    return [weeks[(number * span + (gaps - 1 if late else 0)) // gaps] for number in range(rounds)]


def _at(monday: date, day: int, hour: int, minute: int) -> datetime:
    return datetime.combine(monday + timedelta(days=day - 1), time(hour, minute), PARIS)
