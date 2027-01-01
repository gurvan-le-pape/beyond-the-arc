"""What `match` reads and writes of the fixtures, inside the caller's transaction."""

from collections.abc import Collection
from datetime import datetime, timedelta
from typing import Literal, NamedTuple

from engine.match.lock import Connection

type Side = Literal["home", "away"]

# Whole seconds: the first play is dated a second after the start, never ahead of it.
AFTER_ITS_TIME = timedelta(seconds=1)
# Longer than any match. One that is later is of the past: it is not played live.
LATEST_START = timedelta(hours=3)


class Due(NamedTuple):
    """A match whose time has come."""

    id: int
    level: str


def now(connection: Connection) -> datetime:
    """The database's time, which every match is played by."""
    return connection.execute("SELECT clock_timestamp()").fetchone()[0]


def due(connection: Connection, at: datetime) -> list[Due]:
    """The matches to start at that instant, the earliest first."""
    return [
        Due(*row)
        for row in connection.execute(
            """
            SELECT matches.id, level
            FROM matches JOIN pools ON pools.id = pool_id
              JOIN championships ON championships.id = championship_id
            WHERE status = 'scheduled' AND starts_at <= %s AND starts_at > %s
            ORDER BY starts_at, matches.id
            """,
            (at - AFTER_ITS_TIME, at - LATEST_START),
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
