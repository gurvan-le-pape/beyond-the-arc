"""The `replay` command: asks the engine that is playing to take up a match it had set aside.

That engine alone may write, so this command reads, asks, and waits for what it does.
"""

import logging
import os
import time

from engine.match import lock, storage
from engine.match.lock import Connection

logger = logging.getLogger(__name__)

# An engine between two connections hears nothing, so it is asked more than once: each time
# after longer than a turn takes, or it would play the match twice before it answers.
TIMES = 3
SECONDS_FOR_AN_ANSWER = 10


def run(match_id: int) -> None:
    if "DATABASE_URL" not in os.environ:
        raise SystemExit("Replay: started without DATABASE_URL, so no match can be played again.")
    with lock.connect_to_read() as connection:
        if refusal := storage.why_not_replayed(connection, match_id):
            raise SystemExit(f"Match {match_id} is not played again: {refusal} Nothing changed.")
        storage.hear_failed_replays(connection)
        for _ in range(TIMES):
            storage.ask_replay(connection, match_id)
            if _taken_up(connection, match_id):
                logger.info("Match %s is played again.", match_id)
                return
    raise SystemExit(
        f"Match {match_id}: no engine took it up in {TIMES * SECONDS_FOR_AN_ANSWER} s. See that one"
        " is playing, then ask again."
    )


def _taken_up(connection: Connection, match_id: int) -> bool:
    """Whether it was, as soon as it is known. Ends the command if the match has failed again."""
    until = time.monotonic() + SECONDS_FOR_AN_ANSWER
    while time.monotonic() < until:
        if match_id in storage.failed_replays(connection, seconds=0.5):
            raise SystemExit(
                f"Match {match_id} met a fault again, which Sentry has. It stays as it was saved."
            )
        if storage.state(connection, match_id) != "no_result":
            return True
    return False
