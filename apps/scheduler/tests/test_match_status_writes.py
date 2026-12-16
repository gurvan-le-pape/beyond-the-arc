"""
The scheduler's side of a match's status: claimed matches come back earliest
first, each is dispatched, and a run that breaks moves only a generating match,
back to scheduled when the database is at fault, to failed otherwise. What the status writes themselves do to a row is checked against a
real database in tests/db.
"""

from datetime import UTC, datetime
from unittest.mock import MagicMock

import psycopg
import pytest
from psycopg_pool import PoolTimeout

from db.repositories import match_repository
from db.repositories.match_repository import ScheduledMatch


def match(match_id: int = 7) -> ScheduledMatch:
    return ScheduledMatch(match_id, 1, 2, datetime(2026, 11, 6, tzinfo=UTC), "regional")


@pytest.fixture
def scheduler(monkeypatch):
    import scheduler as module

    pool = MagicMock()
    monkeypatch.setattr(module.connection, "get_pool", lambda: pool)
    return module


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


@pytest.mark.parametrize(
    "error",
    [
        psycopg.errors.AdminShutdown("terminating connection due to administrator command"),
        psycopg.OperationalError("server closed the connection unexpectedly"),
        PoolTimeout("couldn't get a connection after 30.00 sec"),
    ],
    ids=["shutdown", "lost-connection", "no-connection"],
)
def test_a_match_the_database_interrupted_goes_back_to_scheduled(scheduler, monkeypatch, error):
    transition = MagicMock(return_value=True)
    monkeypatch.setattr(scheduler.match_repository, "transition_match_status", transition)
    generator = MagicMock()
    generator.generate.side_effect = error
    monkeypatch.setattr(scheduler, "_match_generator", generator)

    scheduler._generate_worker(match())

    assert [call.args[1:] for call in transition.call_args_list] == [(7, "generating", "scheduled")]


def test_a_worker_survives_a_database_still_down_at_the_status_write(scheduler, monkeypatch):
    transition = MagicMock(side_effect=PoolTimeout("couldn't get a connection after 30.00 sec"))
    monkeypatch.setattr(scheduler.match_repository, "transition_match_status", transition)
    generator = MagicMock()
    generator.generate.side_effect = psycopg.OperationalError("the connection is lost")
    monkeypatch.setattr(scheduler, "_match_generator", generator)

    scheduler._generate_worker(match())

    transition.assert_called_once()
