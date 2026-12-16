"""
Seeds a migrated, empty database for the end-to-end tests: one small league's
season, with every match whose tip-off has passed played.

The scheduler would set up every league, about 97,000 matches, before the first
poll. The end-to-end journeys need one league with championships, teams,
players and played matches, which Corse (two committees, 15 clubs) gives in
seconds. Run in the scheduler image:

    python -m scripts.e2e_seed
"""

import logging

from db import connection
from db.repositories import match_repository
from generation.match_generator import MatchGenerator
from generation.season_generator import setup_league
from scheduler import configure_logging
from simulation.match_simulator import MatchSimulator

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

    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        due = match_repository.claim_due_matches(cursor)
    if not due:
        raise RuntimeError("No match is due: the journeys need played matches.")

    generator = MatchGenerator(MatchSimulator())
    for match in due:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            generator.generate(cursor, match)
    logger.info("Seeded league %s with %s played match(es).", LEAGUE_NAME, len(due))


if __name__ == "__main__":
    configure_logging()
    # One line per match and team would bury the CI log.
    logging.getLogger("generation").setLevel(logging.WARNING)
    connection.initialize()
    try:
        seed()
    finally:
        connection.get_pool().close()
