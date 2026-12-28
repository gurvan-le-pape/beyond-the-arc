import contextlib

import psycopg
import pytest

from engine.shared import database


def write(connection, text):
    connection.execute("INSERT INTO notes VALUES (%s)", (text,))


def test_a_transaction_is_seen_by_others_once_it_ends(notes):
    with database.connect() as connection:
        connection.execute("SELECT 1")
        with database.transaction(connection):
            write(connection, "first")
            write(connection, "second")
            assert notes() == []
        # Read before the connection closes, which would commit what was left open.
        assert notes() == ["first", "second"]


def test_a_failure_undoes_the_whole_transaction_and_only_it(notes):
    with database.connect() as connection:
        with database.transaction(connection):
            write(connection, "before")
        with pytest.raises(psycopg.errors.NotNullViolation), database.transaction(connection):
            write(connection, "undone")
            write(connection, None)
        with database.transaction(connection):
            write(connection, "then")
        assert notes() == ["before", "then"]


def test_a_transaction_that_would_commit_nothing_is_refused(notes):
    with database.connect() as connection:
        with pytest.raises(RuntimeError, match="already open"), database.transaction(connection):
            with database.transaction(connection):
                write(connection, "inside another")
        connection.autocommit = False
        connection.execute("SELECT 1")
        with pytest.raises(RuntimeError, match="already open"), database.transaction(connection):
            write(connection, "after a read that opened one")
        connection.rollback()
    assert notes() == []


def test_a_transaction_that_caught_an_error_says_it_was_undone(notes):
    with database.connect() as connection:
        with pytest.raises(RuntimeError, match="undone"), database.transaction(connection):
            write(connection, "lost")
            with contextlib.suppress(psycopg.Error):
                write(connection, None)
    assert notes() == []
