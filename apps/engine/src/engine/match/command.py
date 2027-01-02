import logging
import math
import os
import signal
import time
from contextlib import closing
from random import Random

from engine.match import STOP, lock
from engine.match.lock import Connection
from engine.match.turns import Turns
from engine.match.watch import TURN_SECONDS, WATCH
from engine.shared.status import Status

logger = logging.getLogger(__name__)

TICK_SECONDS = 5
# Left of a turn, at least, to play a batch of the past: several times what one takes.
SECONDS_FOR_A_BATCH = 1
# A fault that lasts, or that comes back at each turn, would be 17,000 reports a day.
SECONDS_BETWEEN_REPORTS = 3600


def run() -> None:
    """Runs until one of the STOP signals, which `main` holds, arrives."""
    with Status(silent_after=6 * TICK_SECONDS) as status:
        if "DATABASE_URL" in os.environ:
            _take_turns(status)
        else:
            logger.info("Match: started without DATABASE_URL, so no match is played.")
            while not _asked_to_stop(TICK_SECONDS):
                status.beat()
    logger.info("Match: stopped.")


def _take_turns(status: Status) -> None:
    """Plays whenever this engine holds the lock. Each time it takes it, it starts from the
    database alone. Any fault but a lost connection ends the program, which is started again.

    Without a connection it does not beat: a wrong password is not seen from a database that is
    down, and neither may pass for an engine that plays.
    """
    waiting = False
    reported = -math.inf
    while True:
        try:
            if connection := lock.connect():
                waiting = False
                with closing(connection):
                    _play(connection, status)
                return
            status.beat()
            if not waiting:
                logger.info("Match: another engine is playing, this one waits.")
                waiting = True
        except lock.ConnectionLost as error:
            if time.monotonic() - reported >= SECONDS_BETWEEN_REPORTS:
                logger.exception("Match: the database cannot be reached, nothing is played.")
                reported = time.monotonic()
            else:
                logger.warning("Match: still no lasting connection: %s", error.__cause__)
        if _asked_to_stop(TICK_SECONDS):
            return


def _play(connection: Connection, status: Status) -> None:
    """Until asked to stop."""
    WATCH.lock_taken()
    try:
        turns = Turns(connection, Random())
        standing = turns.standing()
        logger.info(
            "Match: this engine plays. %s matches live, %s late, %s set aside without a result.",
            standing.live, standing.late, standing.without_result,
        )
        while True:
            began = time.monotonic()
            with TURN_SECONDS.time():
                turns.take()
            WATCH.turn_written(began, turns.standing())
            status.beat()
            _play_the_past(turns, until=began + TICK_SECONDS - SECONDS_FOR_A_BATCH)
            if _asked_to_stop(TICK_SECONDS - (time.monotonic() - began)):
                return
    finally:
        WATCH.stop()


def _play_the_past(turns: Turns, *, until: float) -> None:
    """Once the matches being played are written, and as long as the next turn is not near."""
    played = 0
    while time.monotonic() < until and (batch := turns.take_past()):
        played += batch
    if played:
        logger.info("Match: %s matches of the past are over or set aside.", played)


def _asked_to_stop(seconds: float) -> bool:
    """Waits for the signal that long. The wait takes it itself: a handler could run in the
    middle of a write."""
    return signal.sigtimedwait(STOP, max(0, seconds)) is not None
