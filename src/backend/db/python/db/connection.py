"""
Database connection pool using psycopg3 (psycopg).
"""

import logging
import os

from psycopg_pool import ConnectionPool

logger = logging.getLogger(__name__)

_pool: ConnectionPool | None = None

# Seconds to wait for the first connection before startup fails.
CONNECT_TIMEOUT = 60


def initialize() -> None:
    """
    Open this process's pool and wait for its first connection, so an
    unreachable database fails startup (and the container restarts) instead of
    surfacing on the first query. Each process — the scheduler and each of its
    workers — uses one connection at a time.
    """
    global _pool
    _pool = ConnectionPool(conninfo=os.environ["DATABASE_URL"], min_size=1, max_size=2, open=True)
    _pool.wait(timeout=CONNECT_TIMEOUT)
    logger.info("Connection pool initialized.")


def get_pool() -> ConnectionPool:
    """Return the pool directly, for use as a context manager:

        with connection.get_pool().connection() as conn:
            ...

    The context manager commits on clean exit and always returns the
    connection cleanly — no rollback-on-return warnings.
    """
    if _pool is None:
        raise RuntimeError("Connection pool not initialized. Call initialize() first.")
    return _pool
