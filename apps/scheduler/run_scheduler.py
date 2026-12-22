"""
Entry point for the long-running scheduler service: opens the DB connection pool
and runs the live engine of ADR 0008 (engine.py), which sets up the season, replays
its past and plays matches as time passes.
"""

from prometheus_client import start_http_server

from db import connection
from engine import EngineProcess
from utils.logging_utils import configure_logging

# Prometheus scrapes the engine's metrics here (engine.py).
METRICS_PORT = 9100

if __name__ == "__main__":
    configure_logging()
    start_http_server(METRICS_PORT)
    connection.initialize()
    try:
        EngineProcess().run()
    finally:
        connection.get_pool().close()
