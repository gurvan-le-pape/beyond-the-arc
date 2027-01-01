"""What `match` reads and writes, inside the caller's transaction."""

import json
from collections import defaultdict
from collections.abc import Collection, Iterable, Mapping, Sequence
from datetime import datetime, timedelta
from typing import Any, Literal, NamedTuple, Self

from engine.match.box_score import FIGURES
from engine.match.coach import Player
from engine.match.game import Play
from engine.match.lock import Connection
from engine.match.rules import Side
from engine.shared.players import level_of

# Whole seconds: the first play is dated a second after the start, never ahead of it.
AFTER_ITS_TIME = timedelta(seconds=1)
# Longer than any match. One that is later is of the past: it is not played live.
LATEST_START = timedelta(hours=3)

type Teams = Mapping[Side, Sequence[Player]]


class Due(NamedTuple):
    """A match whose time has come."""

    id: int
    level: str
    starts_at: datetime
    home_team_id: int
    away_team_id: int


class Saved(NamedTuple):
    """The row of a match being played, by the names of its columns."""

    match_id: int
    clock_seconds: int
    home_periods: list[int]
    away_periods: list[int]
    on_court: list[int]
    player_ids: list[int]
    # Fifteen for each player, in the order of docs/live-statistics.json.
    statistics: list[int]
    engine_notes_version: int
    engine_notes: dict[str, Any]


class StoredPlay(NamedTuple):
    """A play as `live_plays` holds it, by the names of its columns, its number and times aside."""

    kind: str
    side: Side | None
    player_id: int | None
    other_player_id: int | None
    x_cm: int | None
    y_cm: int | None
    period: int
    clock_seconds: int
    home_score: int
    away_score: int

    @classmethod
    def of(cls, play: Play) -> Self:
        return cls(
            play.kind, play.side,
            play.player and play.player.id, play.other and play.other.id,
            *(play.place or (None, None)),
            play.period, play.clock_seconds, play.home_score, play.away_score,
        )


class Result(NamedTuple):
    """What is kept of a match once it is finished."""

    match_id: int
    home_periods: list[int]
    away_periods: list[int]
    plays: Sequence[StoredPlay]
    # Of everyone who came on, in the order of docs/live-statistics.json.
    statistics: Mapping[int, Sequence[int]]


def now(connection: Connection) -> datetime:
    """The database's time, which every match is played by."""
    return connection.execute("SELECT clock_timestamp()").fetchone()[0]


def due(connection: Connection, at: datetime) -> list[Due]:
    """The matches to start at that instant, the earliest first."""
    return _scheduled(
        connection, "starts_at <= %s AND starts_at > %s", (at - AFTER_ITS_TIME, at - LATEST_START)
    )


def late(connection: Connection, at: datetime, most: int) -> list[Due]:
    """The oldest of the matches too late to start at that instant."""
    return _scheduled(connection, "starts_at <= %s", (at - LATEST_START,), most)


def _scheduled(
    connection: Connection, when: str, times: tuple[datetime, ...], most: int | None = None
) -> list[Due]:
    return [
        Due(*row)
        for row in connection.execute(
            f"""
            SELECT matches.id, level, starts_at, home_team_id, away_team_id
            FROM matches JOIN pools ON pools.id = pool_id
              JOIN championships ON championships.id = championship_id
            WHERE status = 'scheduled' AND {when}
            ORDER BY starts_at, matches.id LIMIT %s
            """,
            (*times, most),
        )
    ]


def counts(connection: Connection, at: datetime) -> tuple[int, int]:
    """How many matches are live, and how many are too late to start."""
    return connection.execute(
        """
        SELECT count(*) FILTER (WHERE status = 'live'),
          count(*) FILTER (WHERE status = 'scheduled' AND starts_at <= %s)
        FROM matches WHERE status IN ('live', 'scheduled')
        """,
        (at - LATEST_START,),
    ).fetchone()


def start(connection: Connection, ids: Collection[int]) -> None:
    _leave_scheduled(connection, ids, "status = 'live'")


def forfeit(connection: Connection, ids: Collection[int], *, missing: Side) -> None:
    """20-0 against the team that did not come. Nothing else is kept of a forfeit."""
    score = "0, 20" if missing == "home" else "20, 0"
    _leave_scheduled(
        connection, ids, f"status = 'forfeit', (home_score, away_score) = ({score})"
    )


def _leave_scheduled(connection: Connection, ids: Collection[int], changes: str) -> None:
    written = connection.execute(
        f"UPDATE matches SET {changes} WHERE id = ANY(%s) AND status = 'scheduled'", (list(ids),)
    ).rowcount
    if written != len(ids):
        raise RuntimeError(f"{len(ids)} matches to start, {written} of them still scheduled.")
    if ids:
        _tell_the_api(connection)


def rosters(connection: Connection, team_ids: Iterable[int]) -> dict[int, list[Player]]:
    """The players of each team, always in the same order."""
    of_team = defaultdict(list)
    for team_id, player_id, position in connection.execute(
        """
        SELECT team_id, player_id, position
        FROM registrations JOIN players ON players.id = player_id
        WHERE team_id = ANY(%s) ORDER BY team_id, player_id
        """,
        (list(team_ids),),
    ):
        of_team[team_id].append(Player(player_id, position, level_of(player_id)))
    return of_team


def saved(connection: Connection) -> list[tuple[int, int, Saved]]:
    """Every live match where it stands, after its two teams."""
    columns = ", ".join(f"live_matches.{name}" for name in Saved._fields)
    rows = connection.execute(
        f"""
        SELECT id, home_team_id, away_team_id, {columns}
        FROM matches LEFT JOIN live_matches ON match_id = id
        WHERE status = 'live' ORDER BY id
        """
    ).fetchall()
    if without := [id_ for id_, _, _, match_id, *_ in rows if match_id is None]:
        raise RuntimeError(f"Live matches of which nothing is saved: {without}.")
    return [(home, away, Saved(*row)) for _, home, away, *row in rows]


# Sent whole: one statement for the thousands of rows of a turn.
_ROWS = """
    json_to_recordset(%s::json) AS saved (match_id integer, clock_seconds smallint,
      home_periods smallint[], away_periods smallint[], on_court integer[], player_ids integer[],
      statistics smallint[], engine_notes_version smallint, engine_notes json)
"""


def open_live(connection: Connection, matches: Sequence[Saved]) -> None:
    columns = ", ".join(Saved._fields)
    connection.execute(
        f"INSERT INTO live_matches ({columns}) SELECT {columns} FROM {_ROWS}", (_sent(matches),)
    )


def update_live(connection: Connection, matches: Sequence[Saved]) -> None:
    changes = ", ".join(f"{name} = saved.{name}" for name in Saved._fields[1:])
    written = connection.execute(
        f"UPDATE live_matches SET {changes} FROM {_ROWS} WHERE live_matches.match_id = saved.match_id",
        (_sent(matches),),
    ).rowcount
    if written != len(matches):
        raise RuntimeError(f"{len(matches)} live matches to save, {written} of them still there.")
    _tell_the_api(connection)


def _sent(matches: Sequence[Saved]) -> str:
    return json.dumps([match._asdict() for match in matches], separators=(",", ":"))


def write_plays(
    connection: Connection, plays: Iterable[tuple[int, int, datetime, Play]]
) -> None:
    """Each with its match, its number in it, and when that match began."""
    with connection.cursor().copy(
        """
        COPY live_plays (match_id, number, kind, side, player_id, other_player_id, x_cm, y_cm,
          period, clock_seconds, home_score, away_score, occurred_at) FROM STDIN
        """
    ) as copy:
        for match_id, number, began_at, play in plays:
            copy.write_row((
                match_id, number, *StoredPlay.of(play),
                began_at + timedelta(milliseconds=play.after_ms),
            ))


def plays(connection: Connection, ids: Collection[int]) -> dict[int, list[StoredPlay]]:
    """Every play written of these live matches, in order."""
    of_match = {id_: [] for id_ in ids}
    for match_id, *play in connection.execute(
        f"""
        SELECT match_id, {", ".join(StoredPlay._fields)} FROM live_plays
        WHERE match_id = ANY(%s) ORDER BY match_id, number
        """,
        (list(ids),),
    ):
        of_match[match_id].append(StoredPlay(*play))
    return of_match


def close_live(connection: Connection, ids: Collection[int]) -> None:
    """Removes what is kept only while a match is played: its row, and its plays with it."""
    removed = connection.execute(
        "DELETE FROM live_matches WHERE match_id = ANY(%s)", (list(ids),)
    ).rowcount
    if removed != len(ids):
        raise RuntimeError(f"{len(ids)} live matches to close, {removed} of them still there.")


# What a play does not have, in the lists of a finished match (docs/match-plays.md).
_NOBODY, _NOWHERE = 0, -1
_SIDES = {"home": 1, "away": 2, None: 0}


def finish(
    connection: Connection, results: Sequence[Result], *, was: Literal["scheduled", "live"]
) -> None:
    """The result, every play in one row, and a line for each player who came on."""
    if not results:
        return
    with connection.cursor().copy(
        """
        COPY match_plays (match_id, kinds, sides, player_ids, other_player_ids, xs_cm, ys_cm,
          periods, clocks_seconds, home_scores, away_scores) FROM STDIN
        """
    ) as copy:
        for result in results:
            copy.write_row((result.match_id, *_lists(result.plays)))
    with connection.cursor().copy(
        f"COPY player_match_statistics (match_id, player_id, {', '.join(FIGURES)}) FROM STDIN"
    ) as copy:
        for result in results:
            for player_id, figures in result.statistics.items():
                copy.write_row((result.match_id, player_id, *figures))
    written = connection.execute(
        """
        UPDATE matches SET status = 'finished', home_score = total(result.home),
          away_score = total(result.away), home_periods = result.home, away_periods = result.away
        FROM json_to_recordset(%s::json) AS result (id integer, home smallint[], away smallint[])
        WHERE matches.id = result.id AND status = %s
        """,
        (
            json.dumps([{"id": r.match_id, "home": r.home_periods, "away": r.away_periods} for r in results]),
            was,
        ),
    ).rowcount
    if written != len(results):
        raise RuntimeError(f"{len(results)} matches to finish, {written} of them still {was}.")
    _tell_the_api(connection)


def _lists(plays: Sequence[StoredPlay]) -> list[list]:
    """One for each field, in the order of the columns."""
    rows = [
        (
            play.kind, _SIDES[play.side],
            play.player_id or _NOBODY, play.other_player_id or _NOBODY,
            *((_NOWHERE, _NOWHERE) if play.x_cm is None else (play.x_cm, play.y_cm)),
            play.period, play.clock_seconds, play.home_score, play.away_score,
        )
        for play in plays
    ]
    return [list(field) for field in zip(*rows, strict=True)]


def _tell_the_api(connection: Connection) -> None:
    """That matches have moved, not which: it reads those somebody watches. PostgreSQL sends it
    when the transaction is committed, once however often it was asked, and never if undone."""
    connection.execute("SELECT pg_notify('matches_written', '')")
