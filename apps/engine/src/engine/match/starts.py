"""The start of the matches: who came, and who is on court."""

import logging
from datetime import datetime
from random import Random

from engine.match import storage
from engine.match.live import Live
from engine.match.lock import Connection
from engine.match.rules import Side
from engine.match.storage import Due
from engine.shared.settings import FORFEIT_ODDS

logger = logging.getLogger(__name__)


def start_due(connection: Connection, now: datetime, chance: Random) -> list[Live]:
    """Every match that is due leaves `scheduled` at once, in the caller's transaction: lost by
    forfeit, or live and returned, to be played and saved before that transaction ends.

    Nothing is remembered from one call to the next. A call whose end is not known is settled
    by the next one, which reads what was committed.
    """
    due = storage.due(connection, now)
    if not due:
        return []
    started = begin(connection, due, chance)
    storage.start(connection, [match.match_id for match in started])
    logger.info("Match: %s started, %s lost by forfeit.", len(started), len(due) - len(started))
    return started


def begin(connection: Connection, matches: list[Due], chance: Random) -> list[Live]:
    """Writes the forfeits among them, and returns the others, ready to be played."""
    if not matches:
        return []
    drawn: dict[Side | None, list[Due]] = {None: [], "home": [], "away": []}
    for match in matches:
        drawn[missing_side(match.level, chance)].append(match)
    played = drawn.pop(None)
    for side, lost in drawn.items():
        storage.forfeit(connection, [match.id for match in lost], missing=side)
    rosters = storage.rosters(
        connection, {team for match in played for team in (match.home_team_id, match.away_team_id)}
    )
    return [
        Live.start(
            match.id,
            {"home": rosters[match.home_team_id], "away": rosters[match.away_team_id]},
            match.starts_at,
            # Of its own, so that no match changes another.
            Random(chance.getrandbits(64)),
        )
        for match in played
    ]


def missing_side(level: str, chance: Random) -> Side | None:
    """The team that does not come, or None when the match is played."""
    if chance.random() >= FORFEIT_ODDS[level]:
        return None
    return chance.choice(("home", "away"))
