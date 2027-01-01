"""The engine's access to PostgreSQL: one way to connect, one way to write.

`season` uses it as it is. `match` goes through its lock (engine/match/lock.py).
"""

import os
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg
from psycopg.conninfo import conninfo_to_dict
from psycopg.pq import TransactionStatus

CONNECT_SECONDS = 10
# A network that goes silent closes nothing. Each side then asks the other after 10 s, and gives
# up at 25 s: the program stops waiting, and the server frees the locks of a program that is gone.
SILENCE = {
    "tcp_keepalives_idle": 10,
    "tcp_keepalives_interval": 5,
    "tcp_keepalives_count": 3,
    "tcp_user_timeout": 25_000,
}


def connect() -> psycopg.Connection:
    """A connection to the database DATABASE_URL names.

    With autocommit: otherwise the first read opens a transaction, and a write after it
    stays uncommitted without a word.
    """
    address = os.environ["DATABASE_URL"]
    # Given here, `options` replaces those of the address, which replace PGOPTIONS.
    asked = conninfo_to_dict(address).get("options") or os.environ.get("PGOPTIONS", "")
    return psycopg.connect(
        address,
        autocommit=True,
        connect_timeout=CONNECT_SECONDS,
        # The server's side, then this one's: the same names without `tcp_`, but for the last.
        options=" ".join([asked, *(f"-c {name}={value}" for name, value in SILENCE.items())]),
        **{
            name if name == "tcp_user_timeout" else name.removeprefix("tcp_"): value
            for name, value in SILENCE.items()
        },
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
