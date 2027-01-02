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

# For the other modules of `match`, which do not import psycopg.
type Connection = psycopg.Connection

# Any number no other program locks, under 2^32: `_holds` reads its lower half only.
KEY = 80008


class LockNotHeld(Exception):
    """This connection may not write: another engine may be playing."""


class Refused(Exception):
    """The database refuses what was written: a value, or a row, that it does not allow. The
    transaction is undone."""


class ConnectionLost(Exception):
    """The database cannot be reached any more, and the lock went with the connection.

    The last transaction may have been committed all the same: only the database knows.
    """


def connect() -> Connection | None:
    """The connection that holds the lock, or None while another engine has it."""
    try:
        connection = _connect()
    except psycopg.OperationalError as error:
        raise ConnectionLost from error
    try:
        with _lost_if_closed(connection):
            [taken] = connection.execute("SELECT pg_try_advisory_lock(%s)", (KEY,)).fetchone()
    except BaseException:
        connection.close()
        raise
    if taken:
        return connection
    connection.close()
    return None


def connect_to_read() -> Connection:
    """For a command that only reads, and asks: `transaction` refuses it, and so does the
    database whatever it would write."""
    connection = _connect()
    connection.execute("SET default_transaction_read_only = on")
    return connection


@contextmanager
def transaction(connection: Connection, *, undo: bool = False) -> Iterator[None]:
    """A transaction of `shared/database.py`, refused on a connection that does not hold the lock."""
    try:
        with _lost_if_closed(connection), _transaction(connection, undo=undo):
            if not _holds(connection):
                raise LockNotHeld
            yield
    except (psycopg.IntegrityError, psycopg.DataError) as error:
        raise Refused(str(error)) from error


@contextmanager
def _lost_if_closed(connection: Connection) -> Iterator[None]:
    try:
        yield
    except psycopg.OperationalError as error:
        # The same class also says a lock waited for too long, or a full disk.
        if connection.closed:
            raise ConnectionLost from error
        raise


def _holds(connection: Connection) -> bool:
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
