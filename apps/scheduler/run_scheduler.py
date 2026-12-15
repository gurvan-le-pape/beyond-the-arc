"""
Entry point for the long-running scheduler service.

Initializes the DB connection pool, then hands off to Scheduler.run()
which handles season setup and the match generation poll loop.
"""

from db import connection
from scheduler import Scheduler, configure_logging

if __name__ == "__main__":
    configure_logging()
    connection.initialize()
    try:
        Scheduler().run()
    finally:
        connection.get_pool().close()
