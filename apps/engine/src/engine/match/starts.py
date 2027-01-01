"""Who comes to a match whose time has come, drawn then and not before."""

from collections.abc import Iterable
from random import Random
from typing import NamedTuple

from engine.match.rules import Side
from engine.match.storage import Due
from engine.shared.settings import FORFEIT_ODDS


class Begun(NamedTuple):
    played: list[Due]
    # Lost by forfeit, by the team that did not come.
    missing: dict[Side, list[int]]


def begin(due: Iterable[Due], chance: Random) -> Begun:
    begun = Begun([], {"home": [], "away": []})
    for match in due:
        side = missing_side(match.level, chance)
        if side is None:
            begun.played.append(match)
        else:
            begun.missing[side].append(match.id)
    return begun


def missing_side(level: str, chance: Random) -> Side | None:
    """The team that does not come, or None when the match is played."""
    if chance.random() >= FORFEIT_ODDS[level]:
        return None
    return chance.choice(("home", "away"))
