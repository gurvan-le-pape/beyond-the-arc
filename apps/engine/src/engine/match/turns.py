"""The matches one engine plays while it holds the lock, a turn at a time.

A turn is one transaction: the matches that start, what every live one has played since the last
turn, the result of those that end, and the word to the API. What is in memory is ahead of the
database until it ends, so a turn that fails is never taken again from here: the next engine, or
this one once it has the lock again, starts from what was committed.
"""

from random import Random

from engine.match import lock, storage
from engine.match.live import Live
from engine.match.lock import Connection
from engine.match.result import count_again
from engine.match.starts import start_due


class Turns:
    def __init__(self, connection: Connection, chance: Random) -> None:
        """Takes up every live match where it was saved."""
        self._connection = connection
        self._chance = chance
        with lock.transaction(connection):
            now = storage.now(connection)
            saved = storage.saved(connection)
            rosters = storage.rosters(connection, {team for *teams, _ in saved for team in teams})
        self._playing = [
            Live.resume(
                match,
                {"home": rosters[home], "away": rosters[away]},
                now,
                Random(chance.getrandbits(64)),
            )
            for home, away, match in saved
        ]

    def take(self) -> None:
        connection = self._connection
        with lock.transaction(connection):
            now = storage.now(connection)
            started = start_due(connection, now, self._chance)
            # Of each, the number of its next play, when its seconds began, and its new plays.
            plays = []
            for match in [*started, *self._playing]:
                first = match.plays + 1
                new = match.advance(now)
                plays += [
                    (match.match_id, number, match.began_at, play)
                    for number, play in enumerate(new, first)
                ]
            if started:
                storage.open_live(connection, [match.saved() for match in started])
            if self._playing:
                storage.update_live(connection, [match.saved() for match in self._playing])
            storage.write_plays(connection, plays)
            playing = [*self._playing, *started]
            self._finish([match for match in playing if match.over])
        self._playing = [match for match in playing if not match.over]

    def _finish(self, over: list[Live]) -> None:
        """From the plays the database holds: those of the whole match, whoever played it."""
        if not over:
            return
        plays = storage.plays(self._connection, [match.match_id for match in over])
        results = [count_again(m.saved(), m.teams, plays[m.match_id]) for m in over]
        storage.close_live(self._connection, [match.match_id for match in over])
        storage.finish(self._connection, results, was="live")
