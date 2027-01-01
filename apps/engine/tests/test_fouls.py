import pytest
from tests.sample import team

from engine.match.fouls import Fouls

PLAYER, OTHER = team(1)[:2]
CONTACT, SHOT, CHARGE = "pushing_foul", "2_point_int_shooting_foul", "charging_foul"
TECHNICAL, UNSPORTSMANLIKE = "technical_foul", "unsportsmanlike_foul"


def after(*kinds, by=PLAYER):
    fouls = Fouls()
    for kind in kinds:
        fouls.add(kind, by)
    return fouls


@pytest.mark.parametrize(
    ("before", "kind", "last"),
    [
        ([CONTACT, SHOT, CHARGE], CONTACT, False),
        ([CONTACT, SHOT, CHARGE, CONTACT], CONTACT, True),
        ([CONTACT, SHOT, CHARGE, TECHNICAL], CHARGE, True),
        ([CONTACT, SHOT, CHARGE, CONTACT], TECHNICAL, True),
        ([], TECHNICAL, False),
        ([TECHNICAL], CONTACT, False),
        ([TECHNICAL], TECHNICAL, True),
        ([UNSPORTSMANLIKE], UNSPORTSMANLIKE, True),
        ([TECHNICAL], UNSPORTSMANLIKE, True),
        ([UNSPORTSMANLIKE, CONTACT], TECHNICAL, True),
    ],
)
def test_which_foul_is_a_player_s_last(before, kind, last):
    fouls = after(*before)
    assert fouls.is_last(kind, PLAYER) == last
    assert not fouls.is_last(kind, OTHER)


def test_a_player_s_fouls_follow_from_one_period_to_the_next():
    fouls = after(CONTACT, CONTACT, CONTACT, CONTACT)
    fouls.start_period()
    assert fouls.is_last(CONTACT, PLAYER)


def test_from_the_fifth_of_the_period_a_team_s_fouls_give_free_throws():
    """Every foul of its players counts."""
    fouls = after(CONTACT, SHOT, CHARGE, TECHNICAL)
    assert not fouls.give_free_throws
    fouls.add(CONTACT, OTHER)
    assert fouls.give_free_throws
    fouls.start_period()
    assert not fouls.give_free_throws
