"""The matches one engine plays while it holds the lock, a turn at a time.

What a turn did is written in one transaction: the matches that start, what every live one has
played since the last turn, the result of those that end, those set aside, and the word to the
API. What is in memory is ahead of the database until it ends, so a turn that fails is never
taken again from here: the next engine, or this one once it has the lock again, starts from what
was committed.
"""

import logging
from collections.abc import Callable, Collection, Mapping, Sequence
from datetime import datetime
from random import Random

from engine.match import faults, lock, moves, storage
from engine.match.faults import Faults
from engine.match.game import Play
from engine.match.live import Live
from engine.match.lock import Connection
from engine.match.moves import Move
from engine.match.notes import refuse_unless
from engine.match.starts import Begun, begin
from engine.match.storage import Due, Standing

logger = logging.getLogger(__name__)

# The matches of the past in one transaction. Few, so that those being played never wait long.
BATCH = 20


class Turns:
    def __init__(self, connection: Connection, chance: Random) -> None:
        """Takes up every live match where it was saved."""
        self._connection = connection
        self._chance = chance
        self._playing: list[Live] = []
        # Of the matches it could not take up. The next turn says whose they are.
        self._not_taken_up = Faults()
        with lock.transaction(connection):
            storage.hear_replays(connection)
            # When the last turn was.
            self._last = now = storage.now(connection)
            live = storage.live(connection)
            teams = storage.teams(connection, live)
        for match in live:
            with self._not_taken_up.of(match.id):
                refuse_unless(match.saved is not None, f"Nothing is saved of live match {match.id}")
                self._playing.append(Live.resume(match.saved, teams[match.id], now, self._own_chance()))

    def standing(self) -> Standing:
        """How the matches stood at the last turn: one due since is not late, the next starts it."""
        with lock.transaction(self._connection):
            return storage.standing(self._connection, self._last)

    def _own_chance(self) -> Random:
        """One for each match, so that no match changes another."""
        return Random(self._chance.getrandbits(64))

    def take(self) -> None:
        """Every live match, up to now, and those asked for again by hand."""
        again, asked, found = self._take_up_again()
        now, begun, started, not_started = self._begin(storage.due)
        self._last = now
        found |= self._not_taken_up | not_started
        self._not_taken_up = Faults()
        playing = [*self._playing, *again, *started]
        written = self._play(playing, lambda match: _play_until(match, now), begun, found, asked)
        self._playing = [match for match in playing if match.match_id in written and not match.over]
        lost = sum(map(len, begun.missing.values()))
        if (new := len(written & {match.match_id for match in started})) or lost:
            logger.info("Match: %s started, %s lost by forfeit.", new, lost)
        for match_id in written & asked:
            logger.info("Match: %s is played again, as asked by hand.", match_id)

    def take_past(self) -> int:
        """The oldest matches nobody can see live any more, each played whole by the same play.
        How many there were."""
        _, begun, started, found = self._begin(
            lambda connection, now: storage.late(connection, now, BATCH)
        )
        self._play(started, Live.play_to_the_end, begun, found)
        return len(begun.played) + sum(map(len, begun.missing.values()))

    def _take_up_again(self) -> tuple[list[Live], set[int], Faults]:
        """Those set aside that somebody asks for, from where each was saved, or from its start if
        nothing of it was: both teams had come. Each stays set aside until a turn of it is written."""
        with lock.transaction(self._connection):
            now = storage.now(self._connection)
            refusals = {
                match_id: storage.why_not_replayed(self._connection, match_id)
                for match_id in storage.replays_asked(self._connection)
            }
            asked = {match_id for match_id, refusal in refusals.items() if not refusal}
            matches = storage.under_way(self._connection, asked) if asked else []
            teams = storage.teams(self._connection, matches)
        for match_id in refusals.keys() - asked:
            logger.info("Match: %s is not played again: %s", match_id, refusals[match_id])
        again, found = [], Faults()
        for match in matches:
            with found.of(match.id):
                again.append(
                    Live.resume(match.saved, teams[match.id], now, self._own_chance())
                    if match.saved
                    else Live.start(match.id, teams[match.id], match.starts_at, self._own_chance())
                )
        return again, asked, found

    def _begin(
        self, which: Callable[[Connection, datetime], list[Due]]
    ) -> tuple[datetime, Begun, list[Live], Faults]:
        with lock.transaction(self._connection):
            now = storage.now(self._connection)
            begun = begin(which(self._connection, now), self._chance)
            teams = storage.teams(self._connection, begun.played)
        started, found = [], Faults()
        for match in begun.played:
            with found.of(match.id):
                started.append(
                    Live.start(match.id, teams[match.id], match.starts_at, self._own_chance())
                )
        return now, begun, started, found

    def _play(
        self,
        matches: Sequence[Live],
        play: Callable[[Live], list[Play]],
        begun: Begun,
        found: Faults,
        asked: Collection[int] = (),
    ) -> set[int]:
        """Plays these matches, then writes them. Those that were: the others are set aside, or
        stay so if they were `asked` for again."""
        was = {match.match_id: "live" if match.plays else "scheduled" for match in matches}
        new = {}
        for match in matches:
            with found.of(match.match_id):
                new[match] = play(match)
        over = [match.match_id for match in new if match.over and was[match.match_id] == "live"]
        with lock.transaction(self._connection):
            stored = storage.plays(self._connection, over)
        done = []
        for match, plays in new.items():
            match_id = match.match_id
            with found.of(match_id):
                done.append(
                    moves.move_of(
                        match, plays, stored.get(match_id, []), was=was[match_id], again=match_id in asked
                    )
                )
        self._judge(found, found, asked)
        try:
            self._write(done, begun, found, asked)
        except lock.Refused:
            refused = moves.refused(self._connection, done, faults.WITHOUT_RESULT_AT_MOST)
            if not refused:
                raise
            found |= refused
            self._judge(refused, found, asked)
            done = [move for move in done if move.match_id not in refused]
            self._write(done, begun, found, asked)
        return {move.match_id for move in done}

    def _judge(self, new: Mapping[int, Exception], found: Faults, asked: Collection[int]) -> None:
        """Stops the engine unless each fault is its match's. Those new are told before the write:
        told after, one would be lost with the answer to the commit."""
        if new.keys() - asked:
            others = Faults({id_: error for id_, error in found.items() if id_ not in asked})
            faults.refuse_if_shared(self._connection, others, self._own_chance())
        for match_id, error in new.items():
            what = "met a fault again and stays" if match_id in asked else "cannot go on and is being set"
            logger.error(
                "Match: %s %s aside without a result, the others play on. Once the fault is"
                " corrected, it is played again by hand: `replay %s`.",
                match_id, what, match_id, exc_info=error,
            )

    def _write(self, done: list[Move], begun: Begun, found: Faults, asked: Collection[int]) -> None:
        with lock.transaction(self._connection):
            for side, lost in begun.missing.items():
                storage.forfeit(self._connection, lost, missing=side)
            moves.write(self._connection, done)
            storage.set_aside(self._connection, found.keys() - asked)
            storage.say_replays_failed(self._connection, found.keys() & asked)


def _play_until(match: Live, now: datetime) -> list[Play]:
    """One asked for again that never started may be of the past by then."""
    if not match.plays and match.began_at <= now - storage.LATEST_START:
        return match.play_to_the_end()
    return match.advance(now)
