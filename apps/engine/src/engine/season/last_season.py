"""The season before, as the next one is made from it: closed, or refused."""

from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass
from datetime import datetime
from itertools import permutations
from typing import NamedTuple

import psycopg

from engine.season.championships import Championship, Places
from engine.season.players import Player, Registration
from engine.season.pools import Entry
from engine.season.storage import clubs, last_number
from engine.season.whole_season import Clubs
from engine.shared.ranking import Result, is_valid

NAMED = 10


@dataclass(frozen=True, slots=True)
class PastPool:
    """A pool whose every match is over."""

    id: int
    # By their number of that season.
    teams: Mapping[int, Entry]
    results: list[Result]


@dataclass(frozen=True, slots=True)
class LastSeason:
    year: int
    # Those it was made for: the next one keeps them.
    clubs: Clubs
    registrations: list[Registration]
    # The highest division of an organiser first.
    championships: list[tuple[Championship, list[PastPool]]]
    # Of every season: a player who stopped keeps their number.
    last_player_id: int


class PastMatch(NamedTuple):
    id: int
    pool_id: int
    starts_at: datetime
    result: Result


class NotClosed(Exception):
    """Matches of the season are missing, or have no result."""


def read(connection: psycopg.Connection, year: int) -> LastSeason:
    """The season as its rows tell it, and nothing kept elsewhere."""
    teams_of = defaultdict(dict)
    for id_, pool_id, club_id, number in connection.execute(
        "SELECT id, pool_id, club_id, number FROM teams WHERE season = %s ORDER BY id", (year,)
    ):
        teams_of[pool_id][id_] = Entry(club_id, number)
    return LastSeason(
        year,
        _clubs(connection, year),
        _registrations(connection, year),
        _championships(connection, year, teams_of, _results(connection, year, teams_of)),
        last_number(connection, "players"),
    )


def _clubs(connection: psycopg.Connection, year: int) -> Clubs:
    """Every club of the departments the season was made for, with players or not."""
    codes = connection.execute(
        """SELECT code FROM committees WHERE id IN (
          SELECT committee_id FROM clubs JOIN registrations ON club_id = clubs.id WHERE season = %s)""",
        (year,),
    )
    return clubs(connection, [code for (code,) in codes])


def _registrations(connection: psycopg.Connection, year: int) -> list[Registration]:
    rows = connection.execute(
        """SELECT players.id, name, players.gender, players.birth_date, position,
          season, club_id, category, height_cm
        FROM registrations JOIN players ON players.id = player_id WHERE season = %s""",
        (year,),
    )
    return [Registration(Player(*row[:5]), *row[5:]) for row in rows]


def _results(
    connection: psycopg.Connection, year: int, teams_of: Mapping[int, Mapping[int, Entry]]
) -> dict[int, list[Result]]:
    results = defaultdict(list)

    def matches() -> Iterator[PastMatch]:
        for id_, pool_id, starts_at, *result in connection.execute(
            """SELECT matches.id, pool_id, starts_at,
              home_team_id, away_team_id, home_score, away_score, status
            FROM matches JOIN pools ON pools.id = pool_id WHERE season = %s ORDER BY matches.id""",
            (year,),
        ):
            results[pool_id].append(Result(*result))
            yield PastMatch(id_, pool_id, starts_at, results[pool_id][-1])

    [now] = connection.execute("SELECT now()").fetchone()
    refuse_unless_closed(teams_of, matches(), now)
    return results


def _championships(
    connection: psycopg.Connection,
    year: int,
    teams_of: Mapping[int, Mapping[int, Entry]],
    results: Mapping[int, list[Result]],
) -> list[tuple[Championship, list[PastPool]]]:
    championships = []
    for *organiser, up_and_down, pool_ids in connection.execute(
        """SELECT championships.category, championships.gender, league_id, committee_id, division,
          ARRAY[up_sure, up_shared, up_rivals, down_sure, down_shared], array_agg(pools.id ORDER BY letter)
        FROM championships JOIN pools ON championship_id = championships.id
        WHERE championships.season = %s GROUP BY championships.id ORDER BY division, championships.id""",
        (year,),
    ):
        pools = [PastPool(id_, teams_of[id_], results[id_]) for id_ in pool_ids]
        divided = [list(pool.teams.values()) for pool in pools]
        up, (sure, shared) = Places(*up_and_down[:3]), up_and_down[3:]
        # Down, the rivals are the pools of the championship itself.
        down = Places(sure, shared, len(pools) if shared else 0)
        championships.append((Championship(*organiser, divided, up, down), pools))
    return championships


def refuse_unless_closed(
    teams_of: Mapping[int, Iterable[int]], matches: Iterable[PastMatch], now: datetime
) -> None:
    """Every team of a pool at home to every other once, and each match with a result."""
    faults = {}
    played = Counter()
    for match in matches:
        result = match.result
        played[match.pool_id, result.home, result.away] += 1
        if fault := _fault(match, now):
            faults.setdefault(fault, []).append(f"{match.id}")
    expected = Counter(
        (pool, home, away) for pool, teams in teams_of.items() for home, away in permutations(teams, 2)
    )
    for fault, wrong in (("missing", expected - played), ("one too many", played - expected)):
        if wrong:
            faults[fault] = [
                f"{home} at home to {away} in pool {pool}" for pool, home, away in sorted(wrong.elements())
            ]
    if faults:
        raise NotClosed("; ".join(_named(fault, which) for fault, which in faults.items()))


def _fault(match: PastMatch, now: datetime) -> str | None:
    status = match.result.status
    if status == "scheduled":
        return "late" if match.starts_at <= now else "still to come"
    if status in ("finished", "forfeit"):
        return None if is_valid(match.result) else "with a score that cannot be"
    return {"live": "live", "no_result": "without a result"}.get(status, f"of status {status}")


def _named(fault: str, which: list[str]) -> str:
    more = f" and {len(which) - NAMED:,} more" if len(which) > NAMED else ""
    return f"{len(which):,} {fault}: {', '.join(which[:NAMED])}{more}"
