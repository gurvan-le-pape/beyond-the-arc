"""
A league's season setup against a real PostgreSQL. It is one transaction: a
league with any team in this season's championships is skipped on restart, so
an interrupted setup must leave nothing behind, or that league would stay half
set up for good.
"""

import pytest

from config import SEASON_YEAR
from db import connection
from db.repositories import team_repository
from generation import season_generator

# The smallest league: two committees, 15 clubs.
LEAGUE_NAME = "CORSE"
TABLES = ("championships", "pools", "teams", "players", "matches")


def _counts() -> dict[str, int]:
    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        counts = {}
        for table in TABLES:
            cursor.execute(f"SELECT count(*) FROM {table}")
            counts[table] = cursor.fetchone()[0]
        return counts


def _league_id() -> int:
    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        cursor.execute("SELECT id FROM leagues WHERE name = %s", (LEAGUE_NAME,))
        return cursor.fetchone()[0]


def _is_set_up(league_id: int) -> bool:
    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        return team_repository.league_has_teams(cursor, league_id, SEASON_YEAR)


class Interruption:
    """Makes the setup fail once, while scheduling its fourth pool."""

    def __init__(self) -> None:
        self.scheduled = 0
        self._schedule_pool = season_generator._schedule_pool

    def schedule_pool(self, cursor, pool_id, team_ids, category) -> None:
        self.scheduled += 1
        if self.scheduled == 4:
            raise RuntimeError("interrupted")
        self._schedule_pool(cursor, pool_id, team_ids, category)


@pytest.fixture
def interruption(monkeypatch) -> Interruption:
    interruption = Interruption()
    monkeypatch.setattr(season_generator, "_schedule_pool", interruption.schedule_pool)
    return interruption


def test_an_interrupted_setup_leaves_nothing_and_a_rerun_sets_the_league_up(
    scheduler_pool, interruption
):
    league_id = _league_id()
    before = _counts()

    try:
        season_generator.setup_league(league_id)
        raised = None
    except RuntimeError as error:
        raised = error

    # Three pools were fully written before the failure.
    assert _counts() == before
    assert not _is_set_up(league_id)
    assert str(raised) == "interrupted"

    season_generator.setup_league(league_id)

    after = _counts()
    assert _is_set_up(league_id)
    assert all(after[table] > before[table] for table in TABLES)
