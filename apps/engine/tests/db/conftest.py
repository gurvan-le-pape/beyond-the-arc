"""A database of the tests' own, made for each test then dropped, on the server DATABASE_URL
names: the local stack's by default, and never one that is not local.
"""

import os
from contextlib import contextmanager
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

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
