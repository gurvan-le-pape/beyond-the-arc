"""How often a match is a forfeit, and by whom. What is written of one: tests/db/test_match.py."""

import math
from random import Random

import pytest

from engine.match.starts import missing_side
from engine.shared.settings import FORFEIT_ODDS

DRAWS = 200_000


@pytest.mark.parametrize("level", sorted(FORFEIT_ODDS))
def test_each_level_has_its_odds(level):
    chance = Random(f"forfeits-{level}")
    odds = FORFEIT_ODDS[level]
    forfeits = sum(missing_side(level, chance) is not None for _ in range(DRAWS))

    # Four standard errors: fair draws fail this about once in 16,000.
    assert abs(forfeits / DRAWS - odds) < 4 * math.sqrt(odds * (1 - odds) / DRAWS)


def test_either_team_is_as_likely_to_be_missing():
    chance = Random("sides")
    sides = [missing_side("departmental", chance) for _ in range(DRAWS)]
    home, away = sides.count("home"), sides.count("away")

    assert abs(home / (home + away) - 0.5) < 4 * math.sqrt(0.25 / (home + away))


def test_a_level_without_odds_is_an_error():
    with pytest.raises(KeyError):
        missing_side("international", Random(0))
