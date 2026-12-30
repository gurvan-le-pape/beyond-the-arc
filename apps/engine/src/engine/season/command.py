import logging
import time

import psycopg

from engine.season import checks, cloudflare, last_season, storage
from engine.season.first_season import first_season
from engine.season.last_season import NotClosed
from engine.season.next_season import next_season
from engine.season.whole_season import Season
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
        else:
            _write(connection, _worked_out(connection, year, years, committees, national), dry_run)
    if not dry_run:
        _empty_cloudflare(year)


def _worked_out(
    connection: psycopg.Connection,
    year: int,
    years: list[int],
    committees: list[str] | None,
    national: bool,
) -> Season:
    started = time.monotonic()
    if not years:
        season = first_season(storage.clubs(connection, committees), year, national=national)
    else:
        last = max(years)
        if year != last + 1:
            raise SystemExit(f"After season {last} comes {last + 1}, not {year}: nothing written.")
        if committees or not national:
            raise SystemExit(
                f"Season {year} has the clubs and the levels of season {last}. Run it without"
                " --committees and --without-national: nothing written."
            )
        try:
            season = next_season(last_season.read(connection, last))
        except NotClosed as error:
            raise SystemExit(f"Season {last} is not closed: nothing written. {error}.") from error
    logger.info("Season %s worked out in %.0f s.", year, time.monotonic() - started)
    return season


def _write(connection: psycopg.Connection, season: Season, dry_run: bool) -> None:
    started = time.monotonic()
    with database.transaction(connection, undo=dry_run):
        written = storage.write(connection, season)
        checks.check(connection, season.year)
        seconds = time.monotonic() - started
    for what, number in {**season.counts, **written}.items():
        logger.info("%s: %s", what, f"{number:,}")
    logger.info(
        "Season %s %s: written and checked in %.0f s.",
        season.year,
        "tried, then undone: nothing is written" if dry_run else "written",
        seconds,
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
