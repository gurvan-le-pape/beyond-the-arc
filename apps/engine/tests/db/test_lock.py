import os
import time

import psycopg
import pytest
from psycopg.conninfo import make_conninfo

from engine.match import lock
from engine.shared import database


def write(connection, halfway=lambda: None):
    with lock.transaction(connection):
        connection.execute("INSERT INTO notes VALUES ('written')")
        halfway()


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
        with pytest.raises(lock.ConnectionLost):
            write(first)
        write(second)
    assert notes() == ["written"]


def test_a_write_cut_in_the_middle_leaves_nothing(notes):
    first = lock.connect()
    with pytest.raises(lock.ConnectionLost):
        write(first, halfway=lambda: cut(first))
    assert notes() == []


def test_a_fault_on_a_connection_that_still_answers_is_not_a_lost_one(notes):
    with lock.connect() as owner:
        owner.execute("SET statement_timeout = '10ms'")
        with pytest.raises(psycopg.errors.QueryCanceled):
            write(owner, halfway=lambda: owner.execute("SELECT pg_sleep(1)"))
        owner.execute("SET statement_timeout = 0")
        write(owner)
    assert notes() == ["written"]


def test_no_database_is_a_lost_connection(monkeypatch):
    # Nothing listens there.
    monkeypatch.setenv("DATABASE_URL", "postgres://bta_engine@127.0.0.1:1/none")
    with pytest.raises(lock.ConnectionLost):
        lock.connect()


def test_both_sides_notice_a_network_that_goes_silent(notes):
    with lock.connect() as owner:
        asked = {name: owner.execute(f"SHOW {name}").fetchone()[0] for name in database.SILENCE}
        ours = owner.info.get_parameters()
    assert asked == {
        "tcp_keepalives_idle": "10",
        "tcp_keepalives_interval": "5",
        "tcp_keepalives_count": "3",
        "tcp_user_timeout": "25000",
    }
    names = ("keepalives_idle", "keepalives_interval", "keepalives_count", "tcp_user_timeout")
    assert [ours[name] for name in names] == ["10", "5", "3", "25000"]


def test_the_options_asked_from_outside_are_kept(notes, monkeypatch):
    def timeouts():
        with database.connect() as connection:
            return [connection.execute(f"SHOW {name}").fetchone()[0]
                    for name in ("lock_timeout", "tcp_user_timeout")]

    monkeypatch.setenv("PGOPTIONS", "-c lock_timeout=2s")
    assert timeouts() == ["2s", "25000"]
    address = make_conninfo(os.environ["DATABASE_URL"], options="-c lock_timeout=3s")
    monkeypatch.setenv("DATABASE_URL", address)
    assert timeouts() == ["3s", "25000"]
