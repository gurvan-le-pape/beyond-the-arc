"""Whose a fault is. One match's sets that match aside, and the others play on. Any other stops
the engine: it would set aside one match after another."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from random import Random

from engine.match import lock, moves, notes, storage
from engine.match.live import Live
from engine.match.lock import Connection

# In all. They wait for somebody: so many at once are no longer the fault of each.
WITHOUT_RESULT_AT_MOST = 5
# Before now, for a trial: longer than any match, since no play may be dated ahead.
TRIAL_BEGAN = timedelta(days=1)


class Shared(Exception):
    """Nothing shows that the fault is only that of the matches it was met in."""


class Faults(dict[int, Exception]):
    """What went wrong, by match."""

    @contextmanager
    def of(self, match_id: int) -> Iterator[None]:
        """Around a step that has only this match in hand, and never the database: whatever
        fails there is kept as its fault."""
        try:
            yield
        except Exception as error:
            self[match_id] = error


def refuse_if_shared(connection: Connection, faults: Faults, chance: Random) -> None:
    """Returns only if these faults are shown to be those of their matches."""
    first = next(iter(faults.values()))
    which = f"{len(faults)} matches failed, {', '.join(map(str, list(faults)[:10]))}"
    for error in faults.values():
        if isinstance(error, notes.OtherVersion):
            raise Shared(f"{which}, and this release cannot read what another saved.") from error
    with lock.transaction(connection):
        already = storage.without_result(connection)
        other = storage.to_come(connection, but=list(faults))
    if already + len(faults) > WITHOUT_RESULT_AT_MOST:
        raise Shared(f"{which}, and {already} have no result: too many.") from first
    if other is None:
        raise Shared(f"{which}, and no other is left to try.") from first
    try:
        _try(connection, other, chance)
    except (lock.ConnectionLost, lock.LockNotHeld):
        raise
    except Exception as error:
        raise Shared(f"{which}, and match {other.id} fails too in a trial: {error!r}") from first


def _try(connection: Connection, due: storage.Due, chance: Random) -> None:
    """A whole match through every step, then undone: started, saved, taken up again, over."""
    with lock.transaction(connection, undo=True):
        teams = storage.teams(connection, [due])[due.id]
        now = storage.now(connection)
        match = Live.start(due.id, teams, now - TRIAL_BEGAN, chance)
        half = match.play_to(1800)
        moves.write(connection, [moves.move_of(match, half, [], was="scheduled")])
        [live] = storage.under_way(connection, [due.id])
        match = Live.resume(live.saved, teams, now, chance)
        rest = match.play_to_the_end()
        written = storage.plays(connection, [due.id])[due.id]
        moves.write(connection, [moves.move_of(match, rest, written, was="live")])
