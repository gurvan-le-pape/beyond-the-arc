"""
Scheduler: sets up seasons and simulates due matches.

Simulation is CPU-bound, so matches run in a process pool, one GIL per
worker. Each worker opens its own DB connection pool on first use.
"""

import logging
import os
import signal
import time
from concurrent.futures import ProcessPoolExecutor

import psycopg

from db import connection
from db.repositories import match_repository
from db.repositories.match_repository import ScheduledMatch
from generation.match_generator import MatchGenerator
from generation.season_generator import setup_season
from simulation.match_simulator import MatchSimulator

logger = logging.getLogger(__name__)

POLL_INTERVAL_SECONDS = 60
MAX_WORKERS = 8


# ---------------------------------------------------------------------------
# Worker-level state (initialised once per process)
# ---------------------------------------------------------------------------

_match_generator: MatchGenerator | None = None


def configure_logging() -> None:
    """One log format for the scheduler and each of its worker processes."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )


def _worker_init() -> None:
    """Called once when each worker process starts."""
    configure_logging()
    connection.initialize()

    global _match_generator
    _match_generator = MatchGenerator(MatchSimulator())
    logger.info("Worker initialised (PID %s).", os.getpid())


def _generate_worker(match: ScheduledMatch) -> None:
    """Runs inside a worker process.

    update_match_result() sets status = 'completed' as part of its UPDATE, so
    only the failure path has a status change of its own. An OperationalError is
    the database's (a restart, a lost connection), not the match's: the match
    goes back to `scheduled` for the next poll. Any other error would repeat,
    so it ends in `failed`.
    """
    if _match_generator is None:
        raise RuntimeError("_match_generator not initialised — was _worker_init called?")

    # Each `with pool.connection()` is one transaction: committed on a clean
    # exit, rolled back on an exception. The status write is a second one, so
    # the generation's rollback cannot take it along.
    try:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            _match_generator.generate(cursor, match)
    except psycopg.OperationalError:
        logger.warning("Match %s: database unavailable, back to scheduled.", match.id, exc_info=True)
        _leave_generating(match.id, "scheduled")
    except Exception:
        logger.exception("Match %s: generation failed.", match.id)
        _leave_generating(match.id, "failed")


def _leave_generating(match_id: int, status: str) -> None:
    """
    Move a match whose generation did not finish to `status`. With the database
    still down it stays `generating`: the poll fails on it too, which ends the
    process, and the next start resets it.
    """
    try:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            moved = match_repository.transition_match_status(cursor, match_id, "generating", status)
        if not moved:
            logger.warning("Match %s: no longer generating, not marked %s.", match_id, status)
    except Exception:
        logger.exception("Match %s: failed to update status to '%s'.", match_id, status)


# ---------------------------------------------------------------------------
# Scheduler
# ---------------------------------------------------------------------------

def _exit_during_startup(signum, frame) -> None:
    # No worker runs yet, and PostgreSQL rolls back the open transaction when the
    # connection drops. An exception raised here instead could land inside a
    # psycopg pipeline, which cannot roll back while it is busy.
    logger.info("SIGTERM received during startup, exiting.")
    os._exit(0)


class Scheduler:
    def __init__(self) -> None:
        self._stopping = False
        self.executor = ProcessPoolExecutor(
            max_workers=MAX_WORKERS,
            initializer=_worker_init,
        )

    def run(self) -> None:
        # The container runs this process as PID 1, which the kernel protects from
        # SIGTERM unless it installs a handler.
        signal.signal(signal.SIGTERM, _exit_during_startup)
        self._recover_stuck_matches()
        setup_season()
        signal.signal(signal.SIGTERM, self._request_stop)

        logger.info("Scheduler polling every %ss.", POLL_INTERVAL_SECONDS)
        try:
            while not self._stopping:
                self._poll()
                self._wait_for_next_poll()
        finally:
            # Ensure worker processes are reaped cleanly on KeyboardInterrupt
            # or any other exit so they don't linger with open DB connections.
            # Matches already handed to the workers finish; the rest stay
            # `generating` and the next start resets them.
            self.executor.shutdown(wait=True, cancel_futures=True)
            logger.info("Workers stopped.")

    def _request_stop(self, signum, frame) -> None:
        self._stopping = True

    def _wait_for_next_poll(self) -> None:
        # In one-second steps: a signal does not cut a sleep short when its
        # handler returns normally.
        for _ in range(POLL_INTERVAL_SECONDS):
            if self._stopping:
                return
            time.sleep(1)

    def _recover_stuck_matches(self) -> None:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            count = match_repository.reset_stuck_matches(cursor)
        if count:
            logger.warning("Reset %s stuck 'generating' match(es) to 'scheduled'.", count)

    def _poll(self) -> None:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            due = match_repository.claim_due_matches(cursor)

        for match in due:
            self.executor.submit(_generate_worker, match)

        if due:
            logger.info("Dispatched %s match(es) for generation.", len(due))
