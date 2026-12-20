"""
Entry point for the long-running scheduler service.

Initializes the DB connection pool, then hands off by ENGINE_MODE: `live`, the
default, to the live engine of ADR 0008 (engine.py), which sets up the season,
replays its past and plays matches as time passes; `batch` to Scheduler.run(),
which sets up the season and plays each due match whole.
"""

import os

from prometheus_client import start_http_server

from db import connection
from scheduler import Scheduler, configure_logging

# Prometheus scrapes it in either mode; the engine's own metrics exist only in
# `live` (engine.py).
METRICS_PORT = 9100

if __name__ == "__main__":
    configure_logging()
    start_http_server(METRICS_PORT)
    connection.initialize()
    try:
        if os.environ.get("ENGINE_MODE", "live") == "live":
            from engine import EngineProcess

            EngineProcess().run()
        else:
            Scheduler().run()
    finally:
        connection.get_pool().close()
