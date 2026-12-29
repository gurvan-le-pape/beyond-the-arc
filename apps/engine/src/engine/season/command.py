import logging
import time

import psycopg

from engine.season import checks, cloudflare, storage
from engine.season.first_season import first_season
from engine.shared import database

logger = logging.getLogger(__name__)


def run(year: int, *, committees: list[str] | None, national: bool, dry_run: bool) -> None:
    """One run, whose health is its exit code.

    Run again for a year that is written, it writes nothing and empties Cloudflare again. That
    is also what to do when the answer to the commit was lost, or Cloudflare did not answer.
    """
    with database.connect() as connection:
        storage.take_turn(connection)
        years = storage.years(connection)
        if year in years:
            logger.info("Season %s exists already: nothing written.", year)
        elif years:
            raise SystemExit(f"Season {year} cannot be made from season {max(years)} yet: nothing written.")
        else:
            _write(connection, year, committees, national, dry_run)
    if not dry_run:
        _empty_cloudflare(year)


def _write(
    connection: psycopg.Connection,
    year: int,
    committees: list[str] | None,
    national: bool,
    dry_run: bool,
) -> None:
    clubs = storage.clubs(connection, committees)
    started = time.monotonic()
    season = first_season(clubs, year, national=national)
    worked_out = time.monotonic()
    with database.transaction(connection, undo=dry_run):
        written = storage.write(connection, season)
        checks.check(connection, year)
        checked = time.monotonic()
    for what, number in written.items():
        logger.info("%s: %s", what, f"{number:,}")
    logger.info(
        "Season %s %s: worked out in %.0f s, written and checked in %.0f s.",
        year,
        "tried, then undone: nothing is written" if dry_run else "written",
        worked_out - started,
        checked - worked_out,
    )


def _empty_cloudflare(year: int) -> None:
    try:
        host = cloudflare.empty()
    except cloudflare.NotEmptied as error:
        # The reason is under it, with the exception.
        logger.exception(
            "Season %s is written, but Cloudflare still holds the old pages. Run the same command"
            " again: it writes nothing more, and empties Cloudflare.",
            year,
        )
        raise SystemExit(1) from error
    if host:
        logger.info("Cloudflare emptied for %s.", host)
    else:
        logger.info("No Cloudflare to empty here.")
