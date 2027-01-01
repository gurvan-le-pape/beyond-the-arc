"""Matches played with no database, and the figures of each player in them, counted from the
plays alone."""

import math
from collections import Counter
from collections.abc import Iterator
from random import Random
from typing import NamedTuple

from engine.match.coach import Player
from engine.match.court import zone_of
from engine.match.game import Game, Play
from engine.shared.players import level_of
from engine.shared.plays import (
    AND_ONES,
    BALL_LOST,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    points,
)

# Two of each position, then a guard and a forward.
TEAM = ("PG", "SG", "SF", "PF", "C") * 2 + ("SG", "SF")

COLUMNS = (
    "points", "fouls",
    "three_points_made", "three_points_attempted",
    "two_points_int_made", "two_points_int_attempted",
    "two_points_ext_made", "two_points_ext_attempted",
    "free_throws_made", "free_throws_attempted",
    "assists", "turnovers", "rebounds_offensive", "rebounds_defensive", "steals", "blocks",
)
SHOTS = {"three": "three_points", "paint": "two_points_int", "midrange": "two_points_ext"}
ONE_FIGURE = {
    "offensive_rebound": "rebounds_offensive",
    "defensive_rebound": "rebounds_defensive",
    "steal": "steals",
    "free_throw_missed": "free_throws_attempted",
    "technical_foul": "fouls",
} | dict.fromkeys(BALL_LOST, "turnovers")


class Played(NamedTuple):
    home: list[Player]
    away: list[Player]
    plays: list[Play]

    @property
    def score(self) -> tuple[int, int]:
        return self.plays[-1].home_score, self.plays[-1].away_score

    @property
    def periods(self) -> int:
        return self.plays[-1].period


def team(first_id: int, level: float | None = None) -> list[Player]:
    return [
        Player(number, position, level or level_of(number))
        for number, position in enumerate(TEAM, first_id)
    ]


def play(home: list[Player], away: list[Player], chance: Random) -> Played:
    return Played(home, away, Game(home, away, chance).advance(math.inf))


def matches(count: int, chance: Random) -> Iterator[Played]:
    """Other players in each."""
    for first_id in range(0, count * 100, 100):
        yield play(team(first_id), team(first_id + len(TEAM)), chance)


def figures(plays: list[Play]) -> dict[Player, Counter]:
    """Everyone a play names, those who only come on or go off included."""
    of: dict[Player, Counter] = {}
    for one in plays:
        for player in (one.player, one.other):
            if player:
                of.setdefault(player, Counter())
        if one.player:
            of[one.player].update(_of_the_player(one))
        if one.other:
            of[one.other].update(_of_the_other(one.kind))
    return of


def _of_the_player(one: Play) -> Counter:
    kind = one.kind
    counted = Counter(points=points(kind))
    if kind in ONE_FIGURE:
        counted[ONE_FIGURE[kind]] += 1
    elif kind == "free_throw_made":
        counted.update(["free_throws_made", "free_throws_attempted"])
    elif kind in MADE_SHOTS | AND_ONES:
        shot = SHOTS[(MADE_SHOTS | AND_ONES)[kind]]
        counted.update([f"{shot}_made", f"{shot}_attempted"])
    elif kind in MISSED_SHOTS or kind == "blocked_shot":
        counted[f"{SHOTS[zone_of(one.place)]}_attempted"] += 1
    elif kind in OFFENSIVE_FOULS:
        counted.update(["fouls", "turnovers"])
    elif kind.endswith("_foul") and "shooting" not in kind:
        counted["fouls"] += 1
    return counted


def _of_the_other(kind: str) -> list[str]:
    if kind in MADE_SHOTS:
        return ["assists"]
    if kind == "blocked_shot":
        return ["blocks"]
    if kind == "steal":
        return ["turnovers"]
    return ["fouls"] if kind in AND_ONES or "shooting_foul" in kind else []
