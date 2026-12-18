"""
Entry point for the long-running scheduler service.

Initializes the DB connection pool, then hands off by ENGINE_MODE: `batch`,
the default, to Scheduler.run(), which sets up the season and plays each due
match whole; `live` to the live engine of ADR 0008 (engine.py), which sets up
the season and plays matches as time passes.
"""

import os

from db import connection
from scheduler import Scheduler, configure_logging

if __name__ == "__main__":
    configure_logging()
    connection.initialize()
    try:
        if os.environ.get("ENGINE_MODE", "batch") == "live":
            from engine import EngineProcess

            EngineProcess().run()
        else:
            Scheduler().run()
    finally:
        connection.get_pool().close()
