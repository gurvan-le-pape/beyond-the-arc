import math
from random import Random

import pytest
from tests.sample import matches

from engine.match.court import Place, draw_place, zone_of


@pytest.mark.parametrize(
    ("x_cm", "y_cm", "zone"),
    [
        (750, 158, "paint"),
        (505, 580, "paint"),
        (504, 580, "midrange"),
        (505, 581, "midrange"),
        # The arc: 6.75 m from the rim, which is 1.575 m from the baseline.
        (750, 832, "midrange"),
        (750, 833, "three"),
        # In the corners the line is straight, 90 cm from the sideline.
        (90, 200, "midrange"),
        (89, 200, "three"),
        (1410, 200, "midrange"),
        (1411, 200, "three"),
    ],
)
def test_the_lines_of_the_court(x_cm, y_cm, zone):
    assert zone_of(Place(x_cm, y_cm)) == zone


def test_a_place_drawn_is_in_its_zone_and_on_the_court():
    chance = Random(5)
    for zone in ("three", "paint", "midrange"):
        for _ in range(2000):
            place = draw_place(zone, chance)
            assert zone_of(place) == zone
            assert 0 <= place.x_cm <= 1500
            assert 0 <= place.y_cm <= 1400
            assert math.hypot(place.x_cm - 750, place.y_cm - 157.5) < 675 + 80 + 1


def test_every_shot_of_a_match_has_a_place_its_kind_agrees_with():
    by_name = {"three": "three", "3_point": "three", "layup": "paint", "dunk": "paint",
               "point_int": "paint", "fadeaway": "midrange", "jump_shot": "midrange",
               "point_ext": "midrange"}
    blocked = set()
    for match in matches(30, Random(3)):
        for one in match.plays:
            shot = one.kind.startswith(("made_", "missed_")) or one.kind.endswith("and_1")
            if one.kind == "blocked_shot":
                blocked.add(zone_of(one.place))
            elif shot:
                [zone] = {zone for name, zone in by_name.items() if name in one.kind}
                assert zone_of(one.place) == zone, one
            else:
                assert one.place is None, one
    assert blocked == {"three", "paint", "midrange"}
