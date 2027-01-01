from collections import Counter
from random import Random

import pytest

from engine.match.coach import Player
from engine.match.draws import involved, next_step, pick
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
    assert len(drawn) == len(set(drawn)) == 35
    for kind in drawn:
        assert involved(kind, attackers, defenders, defenders, Random(1)).player
    with pytest.raises(ValueError, match="quarter_start"):
        involved("quarter_start", attackers, defenders, [], Random(1))


def side_of(level):
    return [Player(number, "SF", level) for number in range(5)]


def shots(attack, defence, cost=0):
    """What becomes of 60,000 shots: each kind's share of all, and the part that goes in."""
    chance = Random(4)
    counted = Counter()
    for _ in range(60_000):
        following, kind = next_step("shot_attempt", side_of(attack), side_of(defence), chance, cost)
        counted[kind] += 1
        # The ball goes on from what the play became, not from what was drawn first.
        assert not kind.startswith("made_") or following == "possession"
        assert not kind.startswith("missed_") or following == "rebound"
    taken, going_in = {}, {}
    for made in (kind for kind in counted if kind.startswith("made_")):
        both = counted[made] + counted[made.replace("made_", "missed_")]
        taken[made] = both / 60_000
        going_in[made] = counted[made] / both
    others = {kind: count / 60_000 for kind, count in counted.items() if "made_" not in kind and "missed_" not in kind}
    return taken, going_in, others


@pytest.mark.parametrize(
    ("attack", "defence", "gained"),
    [(1.1, 1.0, 0.03), (1.0, 1.2, -0.06), (1.3, 0.7, 0.08), (0.7, 1.3, -0.08)],
)
def test_the_better_side_makes_more_of_the_same_shots(attack, defence, gained):
    taken, going_in, others = shots(1.0, 1.0)
    taken_after, going_in_after, others_after = shots(attack, defence)

    # Written from the tables by hand: paint, mid-range, three.
    assert going_in["made_layup"] == pytest.approx(0.619, abs=0.015)
    assert going_in["made_fadeaway"] == pytest.approx(0.404, abs=0.015)
    assert going_in["made_step_back_three"] == pytest.approx(0.346, abs=0.015)
    for kind, before in going_in.items():
        assert going_in_after[kind] - before == pytest.approx(gained, abs=0.02), kind
        assert taken_after[kind] == pytest.approx(taken[kind], abs=0.006), kind
    assert others_after == pytest.approx(others, abs=0.006)


def test_a_hurried_shot_goes_in_less_often_and_is_the_same_shot():
    taken, going_in, others = shots(1.0, 1.0)
    taken_after, going_in_after, others_after = shots(1.0, 1.0, cost=0.15)
    for kind, before in going_in.items():
        assert before - going_in_after[kind] == pytest.approx(0.15, abs=0.02), kind
        assert taken_after[kind] == pytest.approx(taken[kind], abs=0.006), kind
    assert others_after == pytest.approx(others, abs=0.006)
