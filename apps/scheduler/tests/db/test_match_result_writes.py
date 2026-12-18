"""
Status writes against a real PostgreSQL. A restart can hand a match back to
`scheduled` while a worker is still simulating it, so two runs of one match can
overlap: every write names the status it expects, and the later run must not
replace the earlier one's result.
"""

from datetime import UTC, datetime

import pytest

from db.repositories import match_repository
from records import Event

DUE = "2000-01-01T12:00:00Z"
BOX_SCORE = {"1": {"points": 80}}


def _row(conn, match_id: int) -> tuple:
    with conn.cursor() as cursor:
        cursor.execute(
            """
            SELECT status, home_team_score, away_team_score, overtime, box_score,
                   home_period_scores, away_period_scores
            FROM matches WHERE id = %s
            """,
            (match_id,),
        )
        return cursor.fetchone()


def _transition(conn, match_id: int, expected: str, new: str) -> bool:
    with conn.cursor() as cursor:
        moved = match_repository.transition_match_status(cursor, match_id, expected, new)
    conn.commit()
    return moved


def _save_result(conn, match_id: int, home: int, away: int, periods: tuple) -> None:
    try:
        with conn.cursor() as cursor:
            match_repository.update_match_result(
                cursor, match_id, home, away, False, False, BOX_SCORE, periods
            )
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def test_a_transition_moves_a_match_only_from_the_expected_status(connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, DUE)

    assert not _transition(conn, match_id, "generating", "failed")
    assert _row(conn, match_id)[0] == "scheduled"

    assert _transition(conn, match_id, "scheduled", "generating")
    assert _row(conn, match_id)[0] == "generating"


def test_a_result_completes_a_generating_match_with_its_period_scores(connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, DUE)
    _transition(conn, match_id, "scheduled", "generating")

    _save_result(conn, match_id, 80, 70, ([20, 20, 20, 20], [15, 20, 15, 20]))

    assert _row(conn, match_id) == (
        "completed", 80, 70, False, BOX_SCORE, [20, 20, 20, 20], [15, 20, 15, 20]
    )


def test_a_second_result_raises_and_leaves_the_first(connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, DUE)
    _transition(conn, match_id, "scheduled", "generating")
    _save_result(conn, match_id, 80, 70, ([20, 20, 20, 20], [15, 20, 15, 20]))
    first = _row(conn, match_id)

    with pytest.raises(RuntimeError, match=f"Match {match_id}"):
        _save_result(conn, match_id, 60, 90, ([15, 15, 15, 15], [20, 25, 25, 20]))

    assert _row(conn, match_id) == first


def test_a_result_for_a_match_handed_back_to_scheduled_raises(connect, insert_matches):
    """A restart reset the match while this run was simulating it."""
    conn = connect()
    [match_id] = insert_matches(conn, DUE)

    with pytest.raises(RuntimeError, match=f"Match {match_id}"):
        _save_result(conn, match_id, 80, 70, ([20, 20, 20, 20], [15, 20, 15, 20]))

    assert _row(conn, match_id) == ("scheduled", None, None, False, None, [], [])


def test_a_completed_match_cannot_be_marked_failed(connect, insert_matches):
    """A worker whose run raised after another run saved the result."""
    conn = connect()
    [match_id] = insert_matches(conn, DUE)
    _transition(conn, match_id, "scheduled", "generating")
    _save_result(conn, match_id, 80, 70, ([20, 20, 20, 20], [15, 20, 15, 20]))

    assert not _transition(conn, match_id, "generating", "failed")
    assert _row(conn, match_id)[0] == "completed"


def test_events_are_written_with_their_game_clock_and_team(connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, DUE)
    tip_off = Event("tip_off", occurred_at=datetime(2000, 1, 1, 12, tzinfo=UTC), period=1, clock_seconds=600)
    timeout = Event("timeout", occurred_at=datetime(2000, 1, 1, 12, 5, tzinfo=UTC), period=1, clock_seconds=310,
                    team="away")
    buzzer = Event("quarter_end", occurred_at=datetime(2000, 1, 1, 12, 12, tzinfo=UTC), period=1, clock_seconds=0)
    with conn.cursor() as cursor:
        cursor.execute("SELECT home_team_id, away_team_id FROM matches WHERE id = %s", (match_id,))
        home_id, away_id = cursor.fetchone()
        match_repository.insert_match_events_bulk(
            cursor, match_id, [tip_off, timeout, buzzer], {"home": home_id, "away": away_id}
        )
        cursor.execute(
            "SELECT event_type, period, clock_seconds, team_id FROM match_events WHERE match_id = %s ORDER BY id",
            (match_id,),
        )
        rows = cursor.fetchall()
    conn.rollback()

    assert rows == [("tip_off", 1, 600, None), ("timeout", 1, 310, away_id), ("quarter_end", 1, 0, None)]
