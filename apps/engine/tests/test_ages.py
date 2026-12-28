"""A birth year belongs to one category, counted from the year the season starts."""

import pytest

from engine.shared.ages import category_of

# Season 2025-26, from the youngest. U13, U15 and U18 as a league's rules print them.
CHILDREN = {
    2016: "U11", 2015: "U11",
    2014: "U13", 2013: "U13",
    2012: "U15", 2011: "U15",
    2010: "U18", 2009: "U18", 2008: "U18",
}
FROM_18 = [2007, 2006, 2005]
ADULTS = range(2004, 1924, -1)


def test_every_birth_year_of_a_season():
    men = CHILDREN | dict.fromkeys(FROM_18, "U21") | dict.fromkeys(ADULTS, "Seniors")
    women = CHILDREN | dict.fromkeys([*FROM_18, *ADULTS], "Seniors")

    assert {year: category_of(year, "male", 2025) for year in men} == men
    assert {year: category_of(year, "female", 2025) for year in women} == women


@pytest.mark.parametrize(
    ("gender", "career"),
    [
        ("male", ["U11"] * 2 + ["U13"] * 2 + ["U15"] * 2 + ["U18"] * 3 + ["U21"] * 3 + ["Seniors"] * 2),
        ("female", ["U11"] * 2 + ["U13"] * 2 + ["U15"] * 2 + ["U18"] * 3 + ["Seniors"] * 5),
    ],
)
def test_a_player_goes_through_each_category_once(gender, career):
    assert [category_of(2018, gender, season) for season in range(2027, 2041)] == career


def test_a_child_too_young_for_every_category_is_refused():
    with pytest.raises(ValueError, match="No category at 8"):
        category_of(2017, "male", 2025)
