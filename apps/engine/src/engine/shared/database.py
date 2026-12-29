"""The engine's access to PostgreSQL: one way to connect, one way to write.

`season` uses it as it is. `match` goes through its lock (engine/match/lock.py).
"""

import os
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg
from psycopg.pq import TransactionStatus

CONNECT_SECONDS = 10


def connect() -> psycopg.Connection:
    """A connection to the database DATABASE_URL names.

    With autocommit: otherwise the first read opens a transaction, and a write after it
    stays uncommitted without a word.
    """
    return psycopg.connect(
        os.environ["DATABASE_URL"], autocommit=True, connect_timeout=CONNECT_SECONDS
    )


@contextmanager
def transaction(connection: psycopg.Connection, *, undo: bool = False) -> Iterator[None]:
    """Committed at the end of the block, or undone whole if it fails. With `undo`, a trial:
    undone at the end too.

    Refused where the end of the block would commit nothing: inside another transaction, or
    after an error of PostgreSQL that the block caught.
    """
    if connection.info.transaction_status in (TransactionStatus.INTRANS, TransactionStatus.INERROR):
        raise RuntimeError("A transaction is already open on this connection.")
    with connection.transaction(force_rollback=undo):
        yield
        # PostgreSQL then answers the COMMIT by undoing everything, and psycopg says nothing.
        if connection.info.transaction_status == TransactionStatus.INERROR:
            raise RuntimeError("An error was caught inside the transaction, which is undone.")
