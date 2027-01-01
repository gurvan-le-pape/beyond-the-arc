"""Pools of twelve made-up teams, played whole with no database: does the better side win often
enough, and not too often? One match cannot say."""

from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from itertools import permutations
from random import Random
from typing import NamedTuple

from tests.sample import TEAM, play

from engine.match.coach import Coach, Player
from engine.shared.players import level_of
from engine.shared.settings import TARGET_MINUTES

TEAMS = 12


class Pool(NamedTuple):
    # Of the matches, and of them those that the stronger team wins.
    matches: int
    won_by_the_stronger: int
    # Where the strongest team finishes, from 1.
    place_of_the_strongest: int


def pools(count: int) -> list[Pool]:
    """Always the same ones. Two at a time: this is the longest of the engine's tests."""
    with ProcessPoolExecutor(max_workers=2) as workers:
        return list(workers.map(_played, range(count)))


def strength(team: list[Player]) -> float:
    """The level of its players, those who are meant to play more counting for more."""
    starters = Coach(team, Random(0)).on_court
    others = sorted(set(team) - set(starters), key=lambda player: player.level, reverse=True)
    minutes = dict(zip(starters + others, TARGET_MINUTES, strict=True))
    return sum(of * player.level for player, of in minutes.items()) / sum(minutes.values())


def _played(seed: int) -> Pool:
    chance = Random(seed)
    numbers = iter(chance.sample(range(1_000_000), TEAMS * len(TEAM)))
    teams = [
        [Player(number, position, level_of(number)) for position, number in zip(TEAM, numbers, strict=False)]
        for _ in range(TEAMS)
    ]
    strengths = [strength(team) for team in teams]
    wins, difference, won_by_the_stronger = Counter(), Counter(), 0
    fixtures = list(permutations(range(TEAMS), 2))
    for home, away in fixtures:
        scored, conceded = play(teams[home], teams[away], chance).score
        winner, loser = (home, away) if scored > conceded else (away, home)
        wins[winner] += 1
        difference[home] += scored - conceded
        difference[away] += conceded - scored
        won_by_the_stronger += strengths[winner] > strengths[loser]
    table = sorted(range(TEAMS), key=lambda team: (wins[team], difference[team]), reverse=True)
    strongest = strengths.index(max(strengths))
    return Pool(len(fixtures), won_by_the_stronger, table.index(strongest) + 1)
