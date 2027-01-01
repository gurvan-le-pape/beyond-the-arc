"""A database of the tests' own, made for each test then dropped, on the server DATABASE_URL
names: the local stack's by default, and never one that is not local.
"""

import os
from contextlib import contextmanager
from datetime import timedelta
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from engine.match import live, storage
from engine.season import cloudflare
from engine.season import command as season

LOCAL = {"localhost", "127.0.0.1", "::1"}
NAME = "engine_test"
MIGRATED = "engine_test_migrated"
PRISMA = Path(__file__).parents[3] / "api/prisma"


def local_server():
    server = conninfo_to_dict(os.environ.get("DATABASE_URL", "postgresql://postgres@localhost:5432"))
    # `hostaddr` wins over the host, and either may be a list.
    if server.get("host") not in LOCAL or "hostaddr" in server or "service" in server:
        raise RuntimeError("DATABASE_URL is not a local database. Nothing was run.")
    return server


@contextmanager
def made(name, template="template1"):
    """The address of a new database, as the server's own user."""
    server = local_server()
    drop = sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name))
    with psycopg.connect(make_conninfo(**{**server, "dbname": "postgres"}), autocommit=True) as admin:
        # What a run stopped halfway left behind.
        admin.execute(drop)
        admin.execute(
            sql.SQL("CREATE DATABASE {} TEMPLATE {}").format(sql.Identifier(name), sql.Identifier(template))
        )
        yield make_conninfo(**{**server, "dbname": name})
        admin.execute(drop)


@pytest.fixture
def database(monkeypatch):
    """Its address, which DATABASE_URL names too for the length of the test."""
    with made(NAME) as address:
        monkeypatch.setenv("DATABASE_URL", address)
        yield address


@pytest.fixture(scope="session")
def migrated():
    """The name of a database with the tables, the real clubs and the rights, to copy."""
    with made(MIGRATED) as address:
        with psycopg.connect(address, autocommit=True) as owner:
            for file in [*sorted(PRISMA.glob("migrations/*/migration.sql")), PRISMA / "rights.sql"]:
                # Sent whole, a file is one transaction, where no index is built CONCURRENTLY.
                owner.execute(file.read_text(encoding="utf-8").replace(" CONCURRENTLY ", " "))
        yield MIGRATED


@pytest.fixture
def clubs(migrated, monkeypatch):
    """A connection of the owner to a database that holds the real clubs and no season.
    DATABASE_URL names it for the engine, with the engine's own rights."""
    with made(NAME, migrated) as address, psycopg.connect(address, autocommit=True) as owner:
        monkeypatch.setenv("DATABASE_URL", make_conninfo(address, user="bta_engine", password=""))
        yield owner


@pytest.fixture
def notes(database):
    """What another connection reads in a table `notes`, as a list."""
    with psycopg.connect(database, autocommit=True) as reader:
        reader.execute("CREATE TABLE notes (text text NOT NULL)")
        yield lambda: [text for (text,) in reader.execute("SELECT text FROM notes ORDER BY text")]


@pytest.fixture
def owner(clubs, monkeypatch):
    """The owner's connection to a season whose matches are all far ahead. `changes` lists every
    change of a match's state that was committed, and the connection it came by."""
    monkeypatch.setattr(cloudflare, "empty", lambda: None)
    season.run(2026, committees=["04", "05"], national=False, dry_run=False)
    clubs.execute("UPDATE matches SET starts_at = now() + interval '1 day'")
    clubs.execute("""
        CREATE TABLE changes (match_id integer, was text, became text, pid integer);
        CREATE FUNCTION keep_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
        BEGIN
          INSERT INTO changes VALUES (NEW.id, OLD.status, NEW.status, pg_backend_pid());
          RETURN NULL;
        END $$;
        CREATE TRIGGER changes AFTER UPDATE OF status ON matches
          FOR EACH ROW EXECUTE FUNCTION keep_change()""")
    return clubs


@pytest.fixture
def clock(monkeypatch):
    """The time the engine reads, moved by the test, and never ahead of the real one: the
    database refuses a play that has not happened. No match is late for it."""
    monkeypatch.setattr(live, "LATE_SECONDS", 10**6)

    class Clock:
        now = None

        def after(self, seconds):
            self.now += timedelta(seconds=seconds)

    clock = Clock()
    monkeypatch.setattr(storage, "now", lambda _: clock.now)
    return clock
