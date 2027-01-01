"""The start of the matches whose time has come."""

import logging
from random import Random

from engine.match import lock, storage
from engine.match.lock import Connection
from engine.match.storage import Side
from engine.shared.settings import FORFEIT_ODDS

logger = logging.getLogger(__name__)


def start_due(connection: Connection, chance: Random) -> None:
    """Every match that is due leaves `scheduled` at once: live, or lost by forfeit.

    Nothing is remembered from one call to the next. A call whose end is not known is settled
    by the next one, which reads what was committed.
    """
    with lock.transaction(connection):
        due = storage.due(connection, storage.now(connection))
        if not due:
            return
        drawn: dict[Side | None, list[int]] = {None: [], "home": [], "away": []}
        for match in due:
            drawn[missing_side(match.level, chance)].append(match.id)
        played = drawn.pop(None)
        storage.start(connection, played)
        for side, ids in drawn.items():
            storage.forfeit(connection, ids, missing=side)
    logger.info("Match: %s started, %s lost by forfeit.", len(played), len(due) - len(played))


def missing_side(level: str, chance: Random) -> Side | None:
    """The team that does not come, or None when the match is played."""
    if chance.random() >= FORFEIT_ODDS[level]:
        return None
    return chance.choice(("home", "away"))
