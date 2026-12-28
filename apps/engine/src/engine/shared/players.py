"""What both commands know of a player beyond what the database keeps."""

import random

POSITIONS = ("PG", "SG", "SF", "PF", "C")

LOWEST_LEVEL, HIGHEST_LEVEL = 0.7, 1.3


def level_of(player_id: int) -> float:
    """How good a player is, 1 on average, the same at every club and in every season.

    Worked out from the number, never stored: another formula, or another seed, would change
    every player at once, in the middle of their career.
    """
    return random.Random(player_id).uniform(LOWEST_LEVEL, HIGHEST_LEVEL)
