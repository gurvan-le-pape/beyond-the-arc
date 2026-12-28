import time

import psycopg
import pytest

from engine.match import lock
from engine.shared import database


def write(connection):
    with lock.transaction(connection):
        connection.execute("INSERT INTO notes VALUES ('written')")


def cut(connection):
    """As when PostgreSQL ends it: the engine learns it at its next use."""
    with database.connect() as other:
        other.execute("SELECT pg_terminate_backend(%s, 5000)", (connection.info.backend_pid,))


def wait_for_the_lock():
    """PostgreSQL frees it a moment after its connection closes."""
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        if connection := lock.connect():
            return connection
        time.sleep(0.02)
    raise AssertionError("the lock was never freed")


def test_the_connection_that_holds_the_lock_writes(notes):
    with lock.connect() as owner:
        write(owner)
        write(owner)
        assert notes() == ["written", "written"]


def test_a_second_engine_gets_no_connection_until_the_first_leaves(notes):
    with lock.connect():
        assert lock.connect() is None
    with wait_for_the_lock() as next_owner:
        write(next_owner)
    assert notes() == ["written"]


def test_a_write_on_any_other_connection_is_refused(notes):
    with database.connect() as other:
        with pytest.raises(lock.LockNotHeld):
            write(other)
        # Held, but by another connection of the same program.
        with lock.connect(), pytest.raises(lock.LockNotHeld):
            write(other)
        # Another lock is not this one.
        other.execute("SELECT pg_advisory_lock(%s)", (lock.KEY + 1,))
        with pytest.raises(lock.LockNotHeld):
            write(other)
    assert notes() == []


def test_an_engine_that_lost_its_connection_cannot_write_beside_the_next(notes):
    first = lock.connect()
    cut(first)
    with lock.connect() as second:
        with pytest.raises(psycopg.OperationalError):
            write(first)
        write(second)
    assert notes() == ["written"]


def test_a_write_cut_in_the_middle_leaves_nothing(notes):
    first = lock.connect()
    with pytest.raises(psycopg.OperationalError), lock.transaction(first):
        first.execute("INSERT INTO notes VALUES ('half')")
        cut(first)
        first.execute("INSERT INTO notes VALUES ('other half')")
    assert notes() == []
