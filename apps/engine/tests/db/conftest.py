"""A database of the tests' own, made for each test then dropped, on the server DATABASE_URL
names: the local stack's by default, and never one that is not local.
"""

import os

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

LOCAL = {"localhost", "127.0.0.1", "::1"}
NAME = "engine_test"


def local_server():
    server = conninfo_to_dict(os.environ.get("DATABASE_URL", "postgresql://postgres@localhost:5432"))
    # `hostaddr` wins over the host, and either may be a list.
    if server.get("host") not in LOCAL or "hostaddr" in server or "service" in server:
        raise RuntimeError("DATABASE_URL is not a local database. Nothing was run.")
    return server


@pytest.fixture
def database(monkeypatch):
    """Its address, which DATABASE_URL names too for the length of the test."""
    server = local_server()
    drop = sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(NAME))
    with psycopg.connect(make_conninfo(**{**server, "dbname": "postgres"}), autocommit=True) as admin:
        # What a run stopped halfway left behind.
        admin.execute(drop)
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(NAME)))
        address = make_conninfo(**{**server, "dbname": NAME})
        monkeypatch.setenv("DATABASE_URL", address)
        yield address
        admin.execute(drop)


@pytest.fixture
def notes(database):
    """What another connection reads in a table `notes`, as a list."""
    with psycopg.connect(database, autocommit=True) as reader:
        reader.execute("CREATE TABLE notes (text text NOT NULL)")
        yield lambda: [text for (text,) in reader.execute("SELECT text FROM notes ORDER BY text")]
