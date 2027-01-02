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


class UnderWay(NamedTuple):
    """A match that is live, or that was set aside."""

    id: int
    starts_at: datetime
    home_team_id: int
    away_team_id: int
    # None if nothing is saved of it: a fault in a live match.
    saved: Saved | None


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


class Standing(NamedTuple):
    """How many matches are where, other than those over or still to come."""

    live: int
    # Their time has come, and they have not started.
    late: int
    oldest_late_seconds: float
    without_result: int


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


def to_come(connection: Connection, *, but: Collection[int]) -> Due | None:
    """The last of the matches still to come, other than these and those of their teams."""
    found = connection.execute(
        """
        SELECT id FROM matches
        WHERE status = 'scheduled' AND NOT EXISTS (
          SELECT FROM matches AS but WHERE but.id = ANY(%s)
            AND (matches.home_team_id IN (but.home_team_id, but.away_team_id)
              OR matches.away_team_id IN (but.home_team_id, but.away_team_id)))
        ORDER BY starts_at DESC LIMIT 1
        """,
        (list(but),),
    ).fetchone()
    return _scheduled(connection, "matches.id = %s", found)[0] if found else None


def _scheduled(
    connection: Connection, when: str, values: tuple, most: int | None = None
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
            (*values, most),
        )
    ]


def standing(connection: Connection, at: datetime) -> Standing:
    """How the matches stand at that instant."""
    return Standing(
        *connection.execute(
            """
            SELECT count(*) FILTER (WHERE status = 'live'),
              count(*) FILTER (WHERE status = 'scheduled'),
              coalesce(extract(epoch FROM %(now)s - min(starts_at) FILTER (WHERE status = 'scheduled')), 0)::float,
              count(*) FILTER (WHERE status = 'no_result')
            FROM matches
            WHERE status IN ('live', 'no_result') OR (status = 'scheduled' AND starts_at <= %(due)s)
            """,
            {"now": at, "due": at - AFTER_ITS_TIME},
        ).fetchone()
    )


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


def teams(connection: Connection, matches: Collection[Due | UnderWay]) -> dict[int, Teams]:
    """The two teams of each match, by its number."""
    of = rosters(connection, {t for match in matches for t in (match.home_team_id, match.away_team_id)})
    return {
        match.id: {"home": of[match.home_team_id], "away": of[match.away_team_id]} for match in matches
    }


def live(connection: Connection) -> list[UnderWay]:
    """Every live match, where it stands."""
    return _under_way(connection, "status = 'live'")


def under_way(connection: Connection, ids: Collection[int]) -> list[UnderWay]:
    """These matches, each from where it was saved."""
    return _under_way(connection, "id = ANY(%s)", (list(ids),))


def _under_way(connection: Connection, which: str, values: tuple = ()) -> list[UnderWay]:
    columns = ", ".join(f"live_matches.{name}" for name in Saved._fields)
    return [
        UnderWay(*match, None if saved[0] is None else Saved(*saved))
        for *match, saved in (
            (*row[:4], row[4:])
            for row in connection.execute(
                f"""
                SELECT id, starts_at, home_team_id, away_team_id, {columns}
                FROM matches LEFT JOIN live_matches ON match_id = id
                WHERE {which} ORDER BY id
                """,
                values,
            )
        )
    ]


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


def without_result(connection: Connection) -> int:
    """How many matches are set aside."""
    return connection.execute("SELECT count(*) FROM matches WHERE status = 'no_result'").fetchone()[0]


def set_aside(connection: Connection, ids: Collection[int]) -> None:
    """What is saved of each stays, for the day it is played again."""
    if not ids:
        return
    written = connection.execute(
        """
        UPDATE matches SET status = 'no_result'
        WHERE id = ANY(%s) AND status IN ('scheduled', 'live')
        """,
        (list(ids),),
    ).rowcount
    if written != len(ids):
        raise RuntimeError(f"{len(ids)} matches to set aside, {written} of them not over.")
    _tell_the_api(connection)


def state(connection: Connection, match_id: int) -> str | None:
    found = connection.execute("SELECT status FROM matches WHERE id = %s", (match_id,)).fetchone()
    return found and found[0]


def why_not_replayed(connection: Connection, match_id: int) -> str | None:
    """None if it may be played again."""
    found = connection.execute(
        """
        SELECT status, season, (SELECT max(year) FROM seasons)
        FROM matches JOIN pools ON pools.id = pool_id WHERE matches.id = %s
        """,
        (match_id,),
    ).fetchone()
    if not found:
        return "no match has this number."
    status, season, last = found
    if status != "no_result":
        return f"it is {status}, not set aside."
    if season != last:
        return f"season {season} is closed, {last} follows it."
    return None


def replay(connection: Connection, ids: Collection[int]) -> None:
    """Back to what each was before it was set aside: live, or still to play."""
    written = connection.execute(
        """
        UPDATE matches SET status = CASE WHEN EXISTS (
          SELECT FROM live_matches WHERE match_id = id) THEN 'live' ELSE 'scheduled' END
        WHERE id = ANY(%s) AND status = 'no_result'
        """,
        (list(ids),),
    ).rowcount
    if written != len(ids):
        raise RuntimeError(f"{len(ids)} matches to play again, {written} of them still set aside.")
    _tell_the_api(connection)


def ask_replay(connection: Connection, match_id: int) -> None:
    """Of the engine that is playing. With none, nobody hears it and nothing is kept of it."""
    connection.execute("SELECT pg_notify('replay', %s)", (str(match_id),))


def hear_replays(connection: Connection) -> None:
    connection.execute("LISTEN replay")


def replays_asked(connection: Connection) -> set[int]:
    """Since the last time."""
    return _heard(connection, seconds=0)


def say_replays_failed(connection: Connection, ids: Collection[int]) -> None:
    """To whoever asked for them."""
    for match_id in ids:
        connection.execute("SELECT pg_notify('replay_failed', %s)", (str(match_id),))


def hear_failed_replays(connection: Connection) -> None:
    connection.execute("LISTEN replay_failed")


def failed_replays(connection: Connection, *, seconds: float) -> set[int]:
    """Those said to have failed, in that time at most."""
    return _heard(connection, seconds=seconds)


def _heard(connection: Connection, *, seconds: float) -> set[int]:
    """What is not a number is nobody's."""
    heard = [note.payload for note in connection.notifies(timeout=seconds, stop_after=1 if seconds else None)]
    return {int(number) for number in heard if number.isdecimal()}


def _tell_the_api(connection: Connection) -> None:
    """That matches have moved, not which: it reads those somebody watches. PostgreSQL sends it
    when the transaction is committed, once however often it was asked, and never if undone."""
    connection.execute("SELECT pg_notify('matches_written', '')")
