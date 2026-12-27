"""Forfeits: how often they are drawn, and by whom. What is saved for one is in tests/db/test_engine.py."""

import math
import random

import pytest

from config import FORFEIT_ODDS
from generation.match_generator import draw_forfeit

DRAWS = 200_000


@pytest.mark.parametrize("level", sorted(FORFEIT_ODDS))
def test_each_level_forfeits_at_its_odds(level):
    rng = random.Random(f"forfeits-{level}")
    odds = FORFEIT_ODDS[level]

    forfeits = sum(draw_forfeit(level, rng) is not None for _ in range(DRAWS))

    # Four standard errors: a fair draw fails this about once in 16,000 runs.
    tolerance = 4 * math.sqrt(odds * (1 - odds) / DRAWS)
    assert abs(forfeits / DRAWS - odds) < tolerance


def test_either_team_can_forfeit_equally_often():
    rng = random.Random("forfeit-sides")

    sides = [draw_forfeit("departmental", rng) for _ in range(DRAWS)]
    home, away = sides.count("home"), sides.count("away")

    total = home + away
    assert abs(home / total - 0.5) < 4 * math.sqrt(0.25 / total)


def test_an_unknown_level_is_an_error():
    rng = random.Random(0)
    with pytest.raises(KeyError):
        draw_forfeit("international", rng)
