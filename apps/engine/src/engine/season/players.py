"""New players, and those of the first season, where everybody is new."""

import random
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta
from itertools import pairwise

from engine.season.names import draw_name
from engine.shared.ages import YOUNGEST, category_of
from engine.shared.players import POSITIONS
from engine.shared.settings import (
    BUILD_SPREAD,
    BUILDS,
    CLUB_SIZE_SPREAD,
    HEIGHTS_CM,
    OLDEST_AT_FIRST,
    PLAYERS_PER_CLUB,
    SENIORS_KEPT_BY_YEAR_OF_AGE,
)

# The ages of each group: it ends where the next one starts.
AGES = {
    group: range(youngest, end)
    for group, (youngest, end) in zip(
        YOUNGEST, pairwise([*YOUNGEST.values(), OLDEST_AT_FIRST + 1]), strict=True
    )
}


@dataclass(frozen=True, slots=True)
class Player:
    id: int
    name: str
    gender: str
    birth_date: date
    position: str


@dataclass(frozen=True, slots=True)
class Registration:
    """A player's season at a club.

    Until the teams are made, a man of 18 to 20 is U21, whether or not the club can make a
    U21 team.
    """

    player: Player
    season: int
    club_id: int
    category: str
    height_cm: int


def first_registrations(club_ids: Iterable[int], season: int) -> list[Registration]:
    """Players for every club, numbered from 1. The same clubs and season give the same ones."""
    chance = random.Random(f"players of {season}")
    registrations = []
    for club_id in sorted(club_ids):
        # 1 on average: a few large clubs, many small ones.
        size = chance.lognormvariate(-(CLUB_SIZE_SPREAD**2) / 2, CLUB_SIZE_SPREAD)
        names = set()
        for gender, groups in PLAYERS_PER_CLUB.items():
            positions = Counter()
            for group, average in groups.items():
                # Those of 18 to 20 may play with the seniors, who then fill what they lack.
                if group != "Seniors":
                    positions.clear()
                for _ in range(_around(chance, average * size)):
                    player_id = len(registrations) + 1
                    registrations.append(
                        new_player(chance, player_id, club_id, gender, group, season, positions, names)
                    )
    return registrations


def new_player(
    chance: random.Random,
    player_id: int,
    club_id: int,
    gender: str,
    group: str,
    season: int,
    positions: Counter,
    names: set[str],
) -> Registration:
    """Someone of the age group, in the position fewest of `positions` hold, with a name that
    is not in `names`, those of the club. Both then count the new player."""
    position = _scarcest(chance, positions)
    positions[position] += 1
    birth_year = season - _age(chance, group)
    player = Player(
        id=player_id,
        name=_new_name(chance, names, gender, birth_year),
        gender=gender,
        birth_date=_day_of(chance, birth_year),
        position=position,
    )
    category = category_of(birth_year, gender, season)
    return Registration(player, season, club_id, category, _height(chance, gender, category, position))


def _around(chance: random.Random, average: float) -> int:
    """A number of players that differs from club to club, `average` over many of them."""
    return chance.binomialvariate(1000, average / 1000)


def _scarcest(chance: random.Random, positions: Counter) -> str:
    """The position fewest of them hold, one of these at random if there are several."""
    fewest = min(positions[position] for position in POSITIONS)
    return chance.choice([position for position in POSITIONS if positions[position] == fewest])


def _age(chance: random.Random, group: str) -> int:
    """The age reached in the year the season starts."""
    ages = AGES[group]
    if group == "Seniors":
        weights = [SENIORS_KEPT_BY_YEAR_OF_AGE ** (age - ages.start) for age in ages]
        return chance.choices(ages, weights)[0]
    return chance.choice(ages)


def _new_name(chance: random.Random, names: set[str], gender: str, birth_year: int) -> str:
    """One that nobody has in the club: two equal lines in a team would look like a fault."""
    name = draw_name(chance, gender, birth_year)
    while name in names:
        name = draw_name(chance, gender, birth_year)
    names.add(name)
    return name


def _day_of(chance: random.Random, year: int) -> date:
    first = date(year, 1, 1)
    return first + timedelta(days=chance.randrange((date(year + 1, 1, 1) - first).days))


def grown(height_cm: int, gender: str, before: str, after: str) -> int:
    """The height in the next category: as tall among its players as among those of the one
    before. Nobody shrinks, and nobody grows from 18, when the usual heights stay the same."""
    if before == after or before in ("U21", "Seniors"):
        return height_cm
    (low, high), (next_low, next_high) = (HEIGHTS_CM[gender][category] for category in (before, after))
    taller = next_low + (next_high - next_low) * (height_cm - low) / (high - low)
    return max(height_cm, round(taller))


def _height(chance: random.Random, gender: str, category: str, position: str) -> int:
    """On the season's measuring day: the category's usual heights, the guards the shortest."""
    low, high = HEIGHTS_CM[gender][category]
    return round(low + (high - low) * chance.gauss(BUILDS[position], BUILD_SPREAD))
