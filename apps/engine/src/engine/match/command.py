import logging
import signal

from engine.match import STOP
from engine.shared.status import Status

logger = logging.getLogger(__name__)

TICK_SECONDS = 5


def run() -> None:
    """Runs until one of the STOP signals, which `main` holds, arrives."""
    with Status(silent_after=6 * TICK_SECONDS) as status:
        logger.info("Match: started, nothing to play yet.")
        # The wait takes the signal itself: a handler could run in the middle of a write.
        while signal.sigtimedwait(STOP, TICK_SECONDS) is None:
            status.beat()
    logger.info("Match: stopped.")
