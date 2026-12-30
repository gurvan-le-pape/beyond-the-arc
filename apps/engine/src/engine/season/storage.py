"""What `season` asks the database before it starts, and how a whole season goes into it."""

from collections.abc import Iterable, Iterator
from datetime import date
from itertools import count, groupby

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

from engine.season.players import Registration
from engine.season.pools import Entry
from engine.season.teams import Team
from engine.season.whole_season import Clubs, Season
from engine.shared.settings import RULES_VERSION

# A team, for the length of a season.
type TeamKey = tuple[str, str, Entry]


# Any number no other program locks.
KEY = 80009


def take_turn(connection: psycopg.Connection) -> None:
    """One run at a time, until this connection ends."""
    [taken] = connection.execute("SELECT pg_try_advisory_lock(%s)", (KEY,)).fetchone()
    if not taken:
        raise SystemExit("Another run is making a season: nothing written.")


def years(connection: psycopg.Connection) -> list[int]:
    return [year for (year,) in connection.execute("SELECT year FROM seasons")]


def clubs(connection: psycopg.Connection, codes: list[str] | None) -> Clubs:
    """Every club, or those of the committees `codes` names."""
    league_of, code_of = {}, {}
    for id_, code, league in connection.execute("SELECT id, code, league_id FROM committees"):
        if codes is None or code in codes:
            league_of[id_], code_of[id_] = league, code
    if unknown := sorted(set(codes or ()) - set(code_of.values())):
        raise SystemExit(f"No committee has the code {', '.join(unknown)}: nothing written.")
    committee_of = dict(
        connection.execute(
            "SELECT id, committee_id FROM clubs WHERE committee_id = ANY(%s)", (list(league_of),)
        ).fetchall()
    )
    if not committee_of:
        raise SystemExit("No club to make a season for: nothing written.")
    return Clubs(committee_of, league_of)


def write(connection: psycopg.Connection, season: Season) -> dict[str, int]:
    """Every row of the season, inside the caller's transaction, and how many of each."""
    connection.execute(
        "INSERT INTO seasons (year, rules_version, tie_decisions, heights_measured_on)"
        " VALUES (%s, %s, %s, %s)",
        (season.year, RULES_VERSION, Jsonb([t._asdict() for t in season.ties]), date(season.year, 9, 1)),
    )
    last_player = last_number(connection, "players")
    championships, pools, team_ids = _numbered(connection, season)
    registered = [
        *(
            (registration, team_ids[_key(team)], shirt)
            for team in season.teams
            for shirt, registration in team.players.items()
        ),
        *((registration, None, None) for registration in season.without_team),
    ]
    return {
        "Championships": _copy(
            connection,
            "championships",
            "id season league_id committee_id category gender division"
            " up_sure up_shared up_rivals down_sure down_shared",
            championships,
        ),
        "Pools": _copy(
            connection, "pools", "id championship_id letter season category gender", pools
        ),
        "Teams": _copy(
            connection,
            "teams",
            "id club_id number pool_id season category gender reason",
            _teams(season, pools, team_ids),
        ),
        "New players": _copy(
            connection,
            "players",
            "id name gender birth_date position",
            # The others are there already, from the season they started.
            (row for row in _players(registered) if row[0] > last_player),
        ),
        "Registrations": _copy(
            connection,
            "registrations",
            "player_id season club_id category gender birth_date height_cm team_id shirt",
            _registrations(registered),
        ),
        "Matches": _copy(
            connection,
            "matches",
            "id pool_id round starts_at home_team_id away_team_id status home_periods away_periods",
            _matches(season, pools, team_ids, last_number(connection, "matches")),
        ),
        "Players without a team": len(season.without_team),
    }


def last_number(connection: psycopg.Connection, table: str) -> int:
    """The highest given to a row of the table, 0 if it is empty."""
    query = sql.SQL("SELECT coalesce(max(id), 0) FROM {}").format(sql.Identifier(table))
    [number] = connection.execute(query).fetchone()
    return number


def _numbered(
    connection: psycopg.Connection, season: Season
) -> tuple[list[tuple], list[tuple], dict[TeamKey, int]]:
    """The rows of the championships and of the pools, and a number for each team, all after
    those of the seasons before."""
    championship_ids, pool_ids, ids_of_teams = (
        count(last_number(connection, table) + 1) for table in ("championships", "pools", "teams")
    )
    championships, pools, team_ids = [], [], {}
    # The pools of one championship follow one another. Two could be equal: compared as objects.
    for _, group in groupby(season.calendar, key=lambda pool: id(pool[0])):
        of_championship = list(group)
        championship = of_championship[0][0]
        category, gender = championship.category, championship.gender
        up, down = championship.up, championship.down
        championship_id = next(championship_ids)
        championships.append((
            championship_id, season.year, championship.league_id, championship.committee_id,
            category, gender, championship.division,
            up.sure, up.shared, up.rivals, down.sure, down.shared,
        ))
        for place, (_, pool, _) in enumerate(of_championship):
            letter = chr(ord("A") + place)
            pools.append((next(pool_ids), championship_id, letter, season.year, category, gender))
            for entry in pool:
                team_ids[category, gender, entry] = next(ids_of_teams)
    return championships, pools, team_ids


def _key(team: Team) -> TeamKey:
    return team.group.category, team.group.gender, Entry(team.group.club_id, team.number)


def _teams(season: Season, pools: list[tuple], team_ids: dict[TeamKey, int]) -> Iterator[tuple]:
    for (pool_id, *_), (championship, pool, _) in zip(pools, season.calendar, strict=True):
        category, gender = championship.category, championship.gender
        for entry in pool:
            id_ = team_ids[category, gender, entry]
            reason = season.reasons.get((category, gender, entry))
            yield id_, entry.club_id, entry.number, pool_id, season.year, category, gender, reason


def _players(registered: list[tuple[Registration, int | None, int | None]]) -> Iterator[tuple]:
    for registration, _, _ in registered:
        player = registration.player
        yield player.id, player.name, player.gender, player.birth_date, player.position


def _registrations(
    registered: list[tuple[Registration, int | None, int | None]],
) -> Iterator[tuple]:
    for registration, team_id, shirt in registered:
        player = registration.player
        yield (
            player.id, registration.season, registration.club_id, registration.category,
            player.gender, player.birth_date, registration.height_cm, team_id, shirt,
        )


def _matches(
    season: Season, pools: list[tuple], team_ids: dict[TeamKey, int], last_match: int
) -> Iterator[tuple]:
    ids = count(last_match + 1)
    for (pool_id, *_), (championship, _, fixtures) in zip(pools, season.calendar, strict=True):
        category, gender = championship.category, championship.gender
        for fixture in fixtures:
            home = team_ids[category, gender, fixture.home]
            away = team_ids[category, gender, fixture.away]
            yield next(ids), pool_id, fixture.round, fixture.starts_at, home, away, "scheduled", [], []


def _copy(connection: psycopg.Connection, table: str, columns: str, rows: Iterable[tuple]) -> int:
    statement = sql.SQL("COPY {} ({}) FROM STDIN").format(
        sql.Identifier(table), sql.SQL(", ").join(map(sql.Identifier, columns.split()))
    )
    with connection.cursor() as cursor:
        with cursor.copy(statement) as copy:
            for row in rows:
                copy.write_row(row)
        return cursor.rowcount
