"""
Fixtures for the tests that run the repositories against a real PostgreSQL.

They run only when TEST_DATABASE_URL names a database migrated by the
backend's Prisma migrations (`npx prisma migrate deploy` in apps/backend), and
refuse one whose name does not end in `_test`: the fixtures commit rows and
delete them, so a stray URL must not reach the dev or production data. In CI
they run at the end of the backend job, on the database its integration tests
use.
"""

import os
from collections.abc import Iterator
from dataclasses import dataclass
from urllib.parse import urlparse

import psycopg
import pytest

from db import connection

TEST_DATABASE_SUFFIX = "_test"


def _test_database_url() -> str | None:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        return None
    database = urlparse(url).path.lstrip("/")
    if not database.endswith(TEST_DATABASE_SUFFIX):
        raise RuntimeError(
            f'Refusing to run against "{database}": '
            f'the database name must end in "{TEST_DATABASE_SUFFIX}".'
        )
    return url


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    if _test_database_url():
        return
    skip = pytest.mark.skip(reason="TEST_DATABASE_URL is not set")
    for item in items:
        if "tests/db/" in item.nodeid:
            item.add_marker(skip)


@pytest.fixture
def connect() -> Iterator:
    """Opens connections to the test database, closing them after the test."""
    url = _test_database_url()
    opened: list[psycopg.Connection] = []

    def open_connection() -> psycopg.Connection:
        conn = psycopg.connect(url)
        opened.append(conn)
        return conn

    yield open_connection
    for conn in opened:
        conn.close()


@dataclass
class Pool:
    championship_id: int
    pool_id: int
    team_ids: list[int]


@pytest.fixture
def pool(connect) -> Iterator[Pool]:
    """
    A championship and a pool of four teams from seeded clubs, committed, and
    removed after the test with everything that hangs off them.
    """
    conn = connect()
    with conn.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO championships (category, season_year, level, division, gender)
            VALUES ('U18', '2099-2100', 'regional', 1, 'male') RETURNING id
            """
        )
        championship_id = cursor.fetchone()[0]
        cursor.execute(
            "INSERT INTO pools (championship_id, letter) VALUES (%s, 'S') RETURNING id",
            (championship_id,),
        )
        pool_id = cursor.fetchone()[0]
        cursor.execute(
            """
            INSERT INTO teams (pool_id, club_id, number)
            SELECT %s, id, 90 FROM clubs ORDER BY id LIMIT 4
            RETURNING id
            """,
            (pool_id,),
        )
        team_ids = sorted(row[0] for row in cursor.fetchall())
    conn.commit()

    yield Pool(championship_id, pool_id, team_ids)

    with conn.cursor() as cursor:
        # By pool, so the teams a test adds to it go too.
        cursor.execute(
            "DELETE FROM matches WHERE home_team_id IN (SELECT id FROM teams WHERE pool_id = %s)",
            (pool_id,),
        )
        cursor.execute("DELETE FROM teams WHERE pool_id = %s", (pool_id,))
        cursor.execute("DELETE FROM championships WHERE id = %s", (championship_id,))
    conn.commit()


@pytest.fixture
def insert_matches(pool):
    """
    Inserts `count` committed `scheduled` matches between the pool's first two
    teams and returns their ids, lowest first. The pool fixture removes them.
    """

    def insert(conn: psycopg.Connection, starts_at: str, count: int = 1) -> list[int]:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO matches (matchday, starts_at, home_team_id, away_team_id, status)
                SELECT 1, %s, %s, %s, 'scheduled' FROM generate_series(1, %s)
                RETURNING id
                """,
                (starts_at, pool.team_ids[0], pool.team_ids[1], count),
            )
            ids = sorted(row[0] for row in cursor.fetchall())
        conn.commit()
        return ids

    return insert


# Parents last: each is removed after the rows that reference it.
SETUP_TABLES = ("matches", "players", "teams", "pools", "championships")


@pytest.fixture
def scheduler_pool(monkeypatch, connect) -> Iterator[None]:
    """
    The scheduler's own connection pool, opened on the test database, for code
    that takes its connections from `connection.get_pool()`. Every row added to
    the tables a season setup writes is removed afterwards, found by an id above
    the highest one before the test.
    """
    conn = connect()
    with conn.cursor() as cursor:
        highest = {}
        for table in SETUP_TABLES:
            cursor.execute(f"SELECT coalesce(max(id), 0) FROM {table}")
            highest[table] = cursor.fetchone()[0]
    conn.commit()
    monkeypatch.setenv("DATABASE_URL", _test_database_url())
    monkeypatch.setattr(connection, "_pool", None)
    connection.initialize()

    yield

    connection.get_pool().close()
    with conn.cursor() as cursor:
        for table in SETUP_TABLES:
            cursor.execute(f"DELETE FROM {table} WHERE id > %s", (highest[table],))
    conn.commit()
