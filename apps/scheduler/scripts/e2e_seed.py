"""
Seeds a migrated, empty database for the end-to-end tests: one small league's
season, played by the live engine up to now.

The scheduler would set up every league, about 97,000 matches, before the first
tick. The end-to-end journeys need one league with championships, teams,
players and played matches, which Corse (two committees, 15 clubs) gives in
seconds. The engine ticks at the database's clock until nothing more tips off:
every match more than three hours past is played whole, as the service replays
a season's past, and a match inside that window is played up to now and left
live, as if the engine stopped there.

Run in the scheduler image:

    python -m scripts.e2e_seed
"""
import logging
import os

import psycopg

from db import connection
from engine import Engine
from generation.season_generator import setup_league
from utils.logging_utils import configure_logging

logger = logging.getLogger(__name__)

LEAGUE_NAME = "CORSE"


def _league_id(cursor) -> int:
    cursor.execute("SELECT id FROM leagues WHERE name = %s;", (LEAGUE_NAME,))
    row = cursor.fetchone()
    if row is None:
        raise RuntimeError(f"League {LEAGUE_NAME} not found: is the static data migrated?")
    return row[0]


def seed() -> None:
    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        league_id = _league_id(cursor)
    setup_league(league_id)

    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as conn:
        engine = Engine(conn)
        played = 0
        while True:
            report = engine.tick(engine.now())
            if report.failed:
                raise RuntimeError(f"Matches failed: {report.failed}.")
            played += report.completed
            if not report.tipped_off:
                break
    if not played:
        raise RuntimeError("No match is due: the journeys need played matches.")
    logger.info("Seeded league %s with %s played match(es), %s left live.", LEAGUE_NAME, played, len(engine.running))

if __name__ == "__main__":
    configure_logging()
    # One line per match and team would bury the CI log.
    logging.getLogger("generation").setLevel(logging.WARNING)
    connection.initialize()
    try:
        seed()
    finally:
        connection.get_pool().close()
