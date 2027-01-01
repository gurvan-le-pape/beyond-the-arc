"""Matches stopped where stopping is hardest, as the database keeps them: a free throw to take,
half-time, an overtime, a player sent off. Written once for each version of the engine's notes,
then never changed: later releases must read them.

    PYTHONPATH=src python -m tests.saved_matches
"""

import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from random import Random
from typing import NamedTuple

from tests.sample import team

from engine.match import notes
from engine.match.coach import Player
from engine.match.live import Live, Teams
from engine.match.storage import Saved
from engine.shared.players import level_of

STARTS_AT = datetime(2027, 1, 9, 19, 30, tzinfo=UTC)
FOLDER = Path(__file__).with_name("notes")


class Stopped(NamedTuple):
    what: str
    teams: Teams
    saved: Saved


def at(second: int) -> datetime:
    return STARTS_AT + timedelta(seconds=second)


def teams(first_id: int, players: int = 12) -> Teams:
    return {"home": team(first_id)[:players], "away": team(first_id + 50)[:players]}


def path(version: int) -> Path:
    return FOLDER / f"v{version}.json"


def committed(version: int) -> list[Stopped]:
    return [
        Stopped(
            what,
            {
                side: [Player(number, position, level_of(number)) for number, position in players]
                for side, players in of.items()
            },
            Saved(**saved),
        )
        for what, of, saved in json.loads(path(version).read_text())
    ]


WANTED = {
    "a free throw to take": lambda saved: saved.engine_notes["game"]["at_the_line"],
    "half-time": lambda saved: len(saved.home_periods) == 3 and saved.clock_seconds == 600,
    "an overtime": lambda saved: len(saved.home_periods) == 5 and saved.clock_seconds < 200,
    "a player sent off, and an empty bench": lambda saved: (
        len(saved.on_court) == 9 and len(saved.home_periods) == 4
    ),
}


def _stopped() -> Iterator[Stopped]:
    wanted = dict(WANTED)
    for seed in range(1, 2000):
        of = teams(seed * 100, 8)
        match = Live.start(seed, of, STARTS_AT, Random(seed))
        second = 0
        while not match.over and wanted:
            second += 5
            match.advance(at(second))
            saved = match.saved()
            for what in [what for what, true in wanted.items() if true(saved)]:
                del wanted[what]
                yield Stopped(what, of, saved)
                break
        if not wanted:
            return


if __name__ == "__main__":
    found = [
        [
            what,
            {side: [[player.id, player.position] for player in players] for side, players in of.items()},
            saved._asdict(),
        ]
        for what, of, saved in _stopped()
    ]
    with path(notes.VERSION).open("x") as file:
        file.write("[\n" + ",\n".join(json.dumps(one) for one in found) + "\n]\n")
