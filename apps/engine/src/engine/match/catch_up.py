"""The matches of the past: those whose time went by, three hours ago or more, with no engine to
play them. Nobody can see them live any more, so each is played whole, by the same play."""

from random import Random

from engine.match import lock, storage
from engine.match.lock import Connection
from engine.match.result import count_again
from engine.match.starts import begin
from engine.match.storage import StoredPlay

# In one transaction. Small, so that the matches being played never wait long for the past.
BATCH = 20


def play_batch(connection: Connection, chance: Random) -> int:
    """The oldest of them, from `scheduled` to over in one transaction. How many there were."""
    with lock.transaction(connection):
        late = storage.late(connection, storage.now(connection), BATCH)
        results = []
        for match in begin(connection, late, chance):
            plays = [StoredPlay.of(play) for play in match.play_to_the_end()]
            results.append(count_again(match.saved(), match.teams, plays))
        storage.finish(connection, results, was="scheduled")
    return len(late)
