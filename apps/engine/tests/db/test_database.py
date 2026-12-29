import contextlib

import psycopg
import pytest

from engine.shared import database


def write(connection, text):
    connection.execute("INSERT INTO notes VALUES (%s)", (text,))


def write_all(connection, *texts):
    with database.transaction(connection):
        for text in texts:
            write(connection, text)


def test_a_transaction_is_seen_by_others_once_it_ends(notes):
    with database.connect() as connection:
        connection.execute("SELECT 1")
        with database.transaction(connection):
            write(connection, "first")
            write(connection, "second")
            assert notes() == []
        # Read before the connection closes, which would commit what was left open.
        assert notes() == ["first", "second"]


def test_a_trial_is_undone_at_its_end(notes):
    with database.connect() as connection:
        with database.transaction(connection, undo=True):
            write(connection, "tried")
        write_all(connection, "then")
        assert notes() == ["then"]


def test_a_failure_undoes_the_whole_transaction_and_only_it(notes):
    with database.connect() as connection:
        write_all(connection, "before")
        with pytest.raises(psycopg.errors.NotNullViolation):
            write_all(connection, "undone", None)
        write_all(connection, "then")
        assert notes() == ["before", "then"]


def test_a_transaction_that_would_commit_nothing_is_refused(notes):
    with database.connect() as connection:
        with database.transaction(connection), pytest.raises(RuntimeError, match="already open"):
            write_all(connection, "inside another")
        connection.autocommit = False
        connection.execute("SELECT 1")
        with pytest.raises(RuntimeError, match="already open"):
            write_all(connection, "after a read that opened one")
        connection.rollback()
    assert notes() == []


def test_a_transaction_that_caught_an_error_says_it_was_undone(notes):
    def catch_an_error(connection):
        with database.transaction(connection):
            write(connection, "lost")
            with contextlib.suppress(psycopg.Error):
                write(connection, None)

    with database.connect() as connection, pytest.raises(RuntimeError, match="undone"):
        catch_an_error(connection)
    assert notes() == []
