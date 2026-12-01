"""
Every write to a match's status names the status it expects.

A match can be handed back to `scheduled` by a restart while a worker is still
simulating it, so two runs of one match can overlap. The later one must not
replace the earlier one's result.
"""

from datetime import UTC, datetime
from unittest.mock import MagicMock

import pytest

from db.repositories import match_repository
from db.repositories.match_repository import ScheduledMatch


def cursor_updating(rows: int) -> MagicMock:
    cursor = MagicMock()
    cursor.rowcount = rows
    return cursor


def match(match_id: int = 7) -> ScheduledMatch:
    return ScheduledMatch(match_id, 1, 2, datetime(2026, 11, 6, tzinfo=UTC), "regional")


def test_a_transition_only_applies_from_the_expected_status():
    cursor = cursor_updating(1)

    assert match_repository.transition_match_status(cursor, 7, "scheduled", "generating")

    sql, params = cursor.execute.call_args.args
    assert "WHERE id = %s AND status = %s" in sql
    assert params == ("generating", 7, "scheduled")


def test_a_transition_reports_a_match_that_has_moved_on():
    assert not match_repository.transition_match_status(cursor_updating(0), 7, "generating", "failed")


def test_a_result_is_only_saved_on_a_generating_match():
    cursor = cursor_updating(1)

    match_repository.update_match_result(cursor, 7, 80, 70, False, False, {}, ([], []))

    assert "status = 'generating'" in cursor.execute.call_args.args[0]


def test_a_result_saves_the_period_scores_home_then_away():
    cursor = cursor_updating(1)

    match_repository.update_match_result(cursor, 7, 5, 3, False, False, {}, ([2, 3], [1, 2]))

    sql, params = cursor.execute.call_args.args
    assert "home_period_scores = %s,\n            away_period_scores = %s" in sql
    assert params[5:] == ([2, 3], [1, 2], 7)


def test_saving_a_result_on_a_match_that_has_moved_on_raises():
    cursor = cursor_updating(0)
    with pytest.raises(RuntimeError, match="Match 7"):
        match_repository.update_match_result(cursor, 7, 80, 70, False, False, {}, ([], []))


@pytest.fixture
def scheduler(monkeypatch):
    # db.connection reads DATABASE_URL on import. Nothing here connects to it.
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    import scheduler as module

    pool = MagicMock()
    monkeypatch.setattr(module.connection, "get_pool", lambda: pool)
    return module


def test_claiming_moves_only_due_scheduled_matches_in_one_statement():
    cursor = MagicMock()
    cursor.fetchall.return_value = []

    match_repository.claim_due_matches(cursor)

    cursor.execute.assert_called_once()
    sql = cursor.execute.call_args.args[0]
    assert "UPDATE matches m SET status = 'generating'" in sql
    assert "m.starts_at <= NOW() AND m.status = 'scheduled'" in sql
    assert "RETURNING" in sql


def test_claimed_matches_come_back_earliest_first():
    later = datetime(2026, 11, 6, 21, tzinfo=UTC)
    earlier = datetime(2026, 11, 6, 20, tzinfo=UTC)
    cursor = MagicMock()
    cursor.fetchall.return_value = [
        (3, 1, 2, later, "regional"),
        (2, 1, 2, earlier, "national"),
        (1, 1, 2, later, "regional"),
    ]

    claimed = match_repository.claim_due_matches(cursor)

    assert [m.id for m in claimed] == [2, 1, 3]
    assert claimed[0] == ScheduledMatch(2, 1, 2, earlier, "national")


def test_poll_dispatches_every_claimed_match(scheduler, monkeypatch):
    monkeypatch.setattr(
        scheduler.match_repository, "claim_due_matches", lambda _cursor: [match(1), match(2)]
    )
    instance = scheduler.Scheduler.__new__(scheduler.Scheduler)
    instance.executor = MagicMock()

    instance._poll()

    assert [call.args[1].id for call in instance.executor.submit.call_args_list] == [1, 2]


def test_poll_with_nothing_due_dispatches_nothing(scheduler, monkeypatch):
    monkeypatch.setattr(scheduler.match_repository, "claim_due_matches", lambda _cursor: [])
    instance = scheduler.Scheduler.__new__(scheduler.Scheduler)
    instance.executor = MagicMock()

    instance._poll()

    instance.executor.submit.assert_not_called()


def test_a_failed_run_marks_only_a_generating_match_failed(scheduler, monkeypatch):
    transition = MagicMock(return_value=False)
    monkeypatch.setattr(scheduler.match_repository, "transition_match_status", transition)
    generator = MagicMock()
    generator.generate.side_effect = RuntimeError("Match 7 is not generating")
    monkeypatch.setattr(scheduler, "_match_generator", generator)

    scheduler._generate_worker(match())

    assert transition.call_args.args[1:] == (7, "generating", "failed")
