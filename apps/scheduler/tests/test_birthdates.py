"""A player's birth year follows the category's age range at the season's start, whatever today's date."""

import random

import pytest

from config import AGE_RANGES, SEASON_START_YEAR
from utils.player_utils import generate_player_birthdate


@pytest.mark.parametrize("category", sorted(AGE_RANGES))
def test_birth_years_span_the_category_age_range(category):
    random.seed(category)
    youngest, oldest = AGE_RANGES[category]
    years = {generate_player_birthdate(category).year for _ in range(3000)}

    assert years == set(range(SEASON_START_YEAR - oldest, SEASON_START_YEAR - youngest + 1))


def test_every_day_of_the_year_can_be_drawn():
    random.seed(0)
    days = {generate_player_birthdate("Seniors").timetuple().tm_yday for _ in range(60000)}

    assert days == set(range(1, 367))
