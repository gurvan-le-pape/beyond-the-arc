"""The engine's notes on a match being played: what its public row does not say, and without
which another engine could not carry on. Each part of a match writes and reads its own; here are
their version, and how what is read is checked.

A release reads the notes of the one before it. When what they hold changes, `VERSION` goes up
and those of the version before are still read.
"""

from collections.abc import Callable, Iterable, Mapping
from typing import Any

VERSION = 1

type Check = Callable[[Any], bool]


class Damaged(Exception):
    """What is saved of a match cannot be one. It is left as it is."""


class OtherVersion(Damaged):
    """Notes this release cannot read: the release is at fault, and not the match."""


def refuse_unless(true: bool, what: str) -> None:
    if not true:
        raise Damaged(what)


def check(kept: Any, shape: Mapping[str, Check]) -> None:
    """These names and no other, each with a value it may have."""
    refuse_unless(isinstance(kept, dict) and kept.keys() == shape.keys(), f"{list(shape)}")
    for name, may_be in shape.items():
        refuse_unless(may_be(kept[name]), name)


def anything(_: Any) -> bool:
    """For what is checked where it is read."""
    return True


def true_or_false(value: Any) -> bool:
    return isinstance(value, bool)


def whole(least: int, most: float = float("inf")) -> Check:
    return lambda value: type(value) is int and least <= value <= most


def one_of(*names: str) -> Check:
    return lambda value: isinstance(value, str) and value in names


def each_side(may_be: Check) -> Check:
    return lambda value: (
        isinstance(value, dict)
        and value.keys() == {"home", "away"}
        and all(map(may_be, value.values()))
    )


def players[P](ids: Any, among: Iterable[P], *, repeated: bool = False) -> list[P]:
    """Those of these numbers, in this order."""
    of_number = {player.id: player for player in among}
    known = isinstance(ids, list) and all(type(one) is int and one in of_number for one in ids)
    refuse_unless(known and (repeated or len(set(ids)) == len(ids)), f"players {ids}")
    return [of_number[one] for one in ids]
