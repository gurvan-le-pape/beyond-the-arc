"""What a turn writes of each match it has played, for all of them at once."""

from collections.abc import Sequence
from datetime import datetime
from typing import Literal, NamedTuple

from engine.match import lock, storage
from engine.match.game import Play
from engine.match.live import Live
from engine.match.lock import Connection
from engine.match.result import count_again
from engine.match.storage import Result, Saved, StoredPlay


class Move(NamedTuple):
    """Either the match where it now stands, with its new plays, or its result."""

    match_id: int
    was: Literal["scheduled", "live"]
    # It was set aside since, and somebody asks for it again.
    again: bool
    saved: Saved
    # Each with its match, its number in it, and when that match began.
    plays: list[tuple[int, int, datetime, Play]]
    result: Result | None


def move_of(
    match: Live,
    new: Sequence[Play],
    written: Sequence[StoredPlay],
    *,
    was: Literal["scheduled", "live"],
    again: bool = False,
) -> Move:
    """`written` are the plays the database holds of a match that is over, before these."""
    saved = match.saved()
    if match.over:
        plays = [*written, *map(StoredPlay.of, new)]
        return Move(match.match_id, was, again, saved, [], count_again(saved, match.teams, plays))
    first = match.plays - len(new) + 1
    numbered = [(match.match_id, number, match.began_at, play) for number, play in enumerate(new, first)]
    return Move(match.match_id, was, again, saved, numbered, None)


def write(connection: Connection, moves: Sequence[Move]) -> None:
    """In the caller's transaction."""
    if again := [move.match_id for move in moves if move.again]:
        storage.replay(connection, again)
    going_on = [move for move in moves if not move.result]
    if started := [move for move in going_on if move.was == "scheduled"]:
        storage.start(connection, [move.match_id for move in started])
        storage.open_live(connection, [move.saved for move in started])
    if others := [move.saved for move in going_on if move.was == "live"]:
        storage.update_live(connection, others)
    if going_on:
        storage.write_plays(connection, [play for move in going_on for play in move.plays])
    if over := [move for move in moves if move.result and move.was == "live"]:
        storage.close_live(connection, [move.match_id for move in over])
        storage.finish(connection, [move.result for move in over], was="live")
    if past := [move.result for move in moves if move.result and move.was == "scheduled"]:
        storage.finish(connection, past, was="scheduled")


def refused(connection: Connection, moves: Sequence[Move], most: int) -> dict[int, Exception]:
    """Those the database refuses, each with its reason, by halves: each half is written alone,
    then undone. It stops looking once it has found more than `most`."""
    found: dict[int, Exception] = {}
    groups = [list(moves)]
    while groups and len(found) <= most:
        group = groups.pop()
        try:
            with lock.transaction(connection, undo=True):
                write(connection, group)
        except lock.Refused as error:
            if len(group) == 1:
                found[group[0].match_id] = error
            else:
                middle = len(group) // 2
                groups += [group[middle:], group[:middle]]
    return found
