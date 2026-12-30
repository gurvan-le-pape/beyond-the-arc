"""How the teams of a league or a committee are cut into divisions, and a division into pools."""

import random
from collections import defaultdict
from typing import NamedTuple

from engine.shared.settings import (
    LARGEST_ONLY_POOL,
    LARGEST_POOL,
    POOLS_OF_DIVISIONS,
    SMALLEST_POOL,
)


class Entry(NamedTuple):
    """A club's team in one category and gender. The same club and number is the same team a
    season later."""

    club_id: int
    number: int


type Pool = list[Entry]
type Division = list[Pool]


def pyramid(chance: random.Random, entries: list[Entry], *, above: int = 0) -> list[Division]:
    """Divisions of one pool, two, then four, filled in the order of `entries`.

    A club's teams must come in the order of their numbers. It has one team in each division,
    except in the last, which takes all that are left. At least eight entries. `above` is the
    number of divisions there are already, higher than these.
    """
    if len(entries) < SMALLEST_POOL:
        raise ValueError(f"No pool can be made of {len(entries)} teams.")
    divisions = []
    waiting = list(entries)
    while True:
        most = POOLS_OF_DIVISIONS[min(above + len(divisions), len(POOLS_OF_DIVISIONS) - 1)]
        pools = _pools_for(len(waiting))
        size = round(len(waiting) / pools) * most
        first_of_club = {}
        for entry in waiting:
            first_of_club.setdefault(entry.club_id, entry)
        division = list(first_of_club.values())[:size]
        if pools <= most or len(division) < SMALLEST_POOL:
            return [*divisions, draw(chance, waiting, pools)]
        divisions.append(draw(chance, division, min(most, _pools_for(len(division)))))
        chosen = set(division)
        waiting = [entry for entry in waiting if entry not in chosen]


def draw(chance: random.Random, entries: list[Entry], pools: int) -> Division:
    """Pools of the same size, to one team. Two teams of a club are in the same one only when
    the club has more teams than there are pools."""
    of_club = defaultdict(list)
    for entry in sorted(entries):
        of_club[entry.club_id].append(entry)
    clubs = list(of_club.values())
    chance.shuffle(clubs)
    # Dealt like cards, so a club's teams, one after the other, go to different pools.
    dealt = [entry for club in clubs for entry in club]
    return [dealt[pool::pools] for pool in range(pools)]


def _pools_for(teams: int) -> int:
    return 1 if teams <= LARGEST_ONLY_POOL else -(-teams // LARGEST_POOL)
