"""One engine plays at a time: the one that holds a lock in the database.

PostgreSQL ties the lock to a connection and frees it when that connection ends, so `match`
writes on that connection and no other: an engine that has lost the lock has lost the means
to write too. No other module of `match` may import what
opens a connection (.importlinter).
"""

from collections.abc import Iterator
from contextlib import contextmanager

import psycopg

from engine.shared.database import connect as _connect
from engine.shared.database import transaction as _transaction

# Any number no other program locks, under 2^32: `_holds` reads its lower half only.
KEY = 80008


class LockNotHeld(Exception):
    """This connection may not write: another engine may be playing."""


def connect() -> psycopg.Connection | None:
    """The connection that holds the lock, or None while another engine has it."""
    connection = _connect()
    try:
        [taken] = connection.execute("SELECT pg_try_advisory_lock(%s)", (KEY,)).fetchone()
    except BaseException:
        connection.close()
        raise
    if taken:
        return connection
    connection.close()
    return None


@contextmanager
def transaction(connection: psycopg.Connection) -> Iterator[None]:
    """A transaction of `shared/database.py`, refused on a connection that does not hold the lock."""
    with _transaction(connection):
        if not _holds(connection):
            raise LockNotHeld
        yield


def _holds(connection: psycopg.Connection) -> bool:
    [held] = connection.execute(
        """
        SELECT EXISTS (
          SELECT FROM pg_locks
          WHERE locktype = 'advisory' AND granted AND pid = pg_backend_pid()
            AND classid = 0 AND objid = %s AND objsubid = 1)
        """,
        (KEY,),
    ).fetchone()
    return held
