from collections import Counter
from random import Random

import pytest

from engine.match.coach import Player
from engine.match.draws import involved, pick
from engine.shared.settings import PLAYS_BETWEEN, SHARES

STRONG, WEAK = Player(1, "C", 1.3), Player(2, "C", 0.7)


def test_a_better_player_does_more_but_does_not_foul_more():
    chance = Random(9)
    rebounds, fouls = (
        Counter(pick([STRONG, WEAK], action, chance) for _ in range(6000))
        for action in ("rebound", "foul")
    )
    assert rebounds[STRONG] / 6000 == pytest.approx(0.65, abs=0.03)
    assert fouls[STRONG] / 6000 == pytest.approx(0.5, abs=0.03)


def test_a_position_does_what_it_is_for():
    guard, centre = Player(1, "PG", 1.0), Player(2, "C", 1.0)
    chance = Random(9)
    blocks = Counter(pick([guard, centre], "block", chance) for _ in range(6000))
    assert blocks[guard] / 6000 == pytest.approx(0.2 / 2.7, abs=0.02)


def test_every_position_has_a_share_of_every_action():
    assert all(set(shares) == {"PG", "SG", "SF", "PF", "C"} for shares in SHARES.values())


def kinds(plays):
    for name, of in plays.items():
        if isinstance(of, tuple):
            yield from kinds(of[1])
        else:
            yield name


def test_every_kind_that_can_be_drawn_has_its_players():
    attackers = [Player(number, "SF", 1.0) for number in range(1, 6)]
    defenders = [Player(number, "SF", 1.0) for number in range(6, 11)]
    drawn = [kind for plays in PLAYS_BETWEEN.values() for kind in kinds(plays)]
    assert len(drawn) == len(set(drawn)) == 34
    for kind in drawn:
        assert involved(kind, attackers, defenders, Random(1)).player
    with pytest.raises(ValueError, match="quarter_start"):
        involved("quarter_start", attackers, defenders, Random(1))
