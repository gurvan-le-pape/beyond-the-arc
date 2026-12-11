"""
claim_due_matches against a real PostgreSQL: the scheduler and its workers may
claim at the same moment, and a match must be generated once, by one of them.
"""

import threading
import time

from db.repositories import match_repository

DUE = "2000-01-01T12:00:00Z"
NOT_YET = "2999-01-01T12:00:00Z"


def _insert_matches(conn, pool, starts_at: str, count: int) -> list[int]:
    home, away = pool.team_ids[0], pool.team_ids[1]
    with conn.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO matches (matchday, starts_at, home_team_id, away_team_id, status)
            SELECT 1, %s, %s, %s, 'scheduled' FROM generate_series(1, %s)
            RETURNING id
            """,
            (starts_at, home, away, count),
        )
        ids = sorted(row[0] for row in cursor.fetchall())
    conn.commit()
    return ids


def _claimed_ids(conn) -> list[int]:
    with conn.cursor() as cursor:
        return [match.id for match in match_repository.claim_due_matches(cursor)]


def _wait_until_blocked(watcher, pid: int) -> None:
    """Waits until the backend `pid` is waiting on a row lock."""
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        with watcher.cursor() as cursor:
            cursor.execute("SELECT wait_event_type FROM pg_stat_activity WHERE pid = %s", (pid,))
            if cursor.fetchone()[0] == "Lock":
                return
        watcher.commit()
        time.sleep(0.05)
    raise AssertionError("the second claim never waited for the first")


def test_claims_due_matches_once_and_leaves_later_ones(connect, pool):
    conn = connect()
    due = _insert_matches(conn, pool, DUE, 3)
    later = _insert_matches(conn, pool, NOT_YET, 1)

    first = _claimed_ids(conn)
    conn.commit()
    again = _claimed_ids(conn)
    conn.commit()

    assert set(due) <= set(first)
    assert not set(later) & set(first)
    assert not set(due) & set(again)
    with conn.cursor() as cursor:
        cursor.execute("SELECT status FROM matches WHERE id = ANY(%s) ORDER BY id", (due + later,))
        assert [row[0] for row in cursor.fetchall()] == ["generating"] * 3 + ["scheduled"]


def test_two_claims_at_once_split_the_due_matches(connect, pool):
    """
    The first claim holds its rows uncommitted while the second runs, as two
    workers' transactions overlap: the second must wait, then skip what the
    first took, so every match goes to exactly one of them.
    """
    first_conn, second_conn, watcher = connect(), connect(), connect()
    due = _insert_matches(first_conn, pool, DUE, 20)

    first = _claimed_ids(first_conn)  # uncommitted: its row locks are held
    second: list[int] = []
    worker = threading.Thread(target=lambda: second.extend(_claimed_ids(second_conn)))
    worker.start()
    _wait_until_blocked(watcher, second_conn.info.backend_pid)
    first_conn.commit()
    worker.join(timeout=10)
    second_conn.commit()

    assert not worker.is_alive()
    mine_first = set(first) & set(due)
    mine_second = set(second) & set(due)
    assert mine_first | mine_second == set(due)
    assert not mine_first & mine_second
