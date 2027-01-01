"""Where shots are taken, in centimetres, on FIBA's court seen from above with the basket at
the bottom: x from the left sideline, y from the baseline."""

import math
from random import Random
from typing import NamedTuple

from engine.shared.plays import MIDRANGE, PAINT, THREE
from engine.shared.settings import THREE_DEPTH_M

_WIDTH = 15
_RIM_X, _RIM_Y = _WIDTH / 2, 1.575
_PAINT_LEFT, _PAINT_RIGHT = _RIM_X - 2.45, _RIM_X + 2.45
_PAINT_TOP = 5.8
_ARC = 6.75
# The three-point line is straight, this far from each sideline, up to where it meets the arc.
_CORNER = 0.9
_CORNER_TOP = _RIM_Y + math.sqrt(_ARC**2 - (_RIM_X - _CORNER) ** 2)


class Place(NamedTuple):
    x_cm: int
    y_cm: int


def zone_of(place: Place) -> str:
    """The paint's line is in the paint, and the three-point line is beyond it."""
    x, y = place.x_cm / 100, place.y_cm / 100
    if y < _CORNER_TOP:
        beyond = not _CORNER <= x <= _WIDTH - _CORNER
    else:
        beyond = math.hypot(x - _RIM_X, y - _RIM_Y) >= _ARC
    if beyond:
        return THREE
    return PAINT if _PAINT_LEFT <= x <= _PAINT_RIGHT and y <= _PAINT_TOP else MIDRANGE


def draw_place(zone: str, chance: Random) -> Place:
    """Drawn again until it is in its zone to the centimetre, as it is stored."""
    while True:
        x, y = _draw_near(zone, chance)
        place = Place(round(x * 100), round(y * 100))
        if zone_of(place) == zone:
            return place


def _draw_near(zone: str, chance: Random) -> tuple[float, float]:
    if zone == PAINT:
        return chance.uniform(_PAINT_LEFT, _PAINT_RIGHT), chance.uniform(_RIM_Y, _PAINT_TOP)
    if zone == MIDRANGE:
        return chance.uniform(0, _WIDTH), chance.uniform(_RIM_Y, _RIM_Y + _ARC)
    angle = chance.uniform(0, math.pi)
    distance = chance.uniform(_ARC, _ARC + THREE_DEPTH_M)
    x = _RIM_X - distance * math.cos(angle)
    return min(max(x, 0), _WIDTH), _RIM_Y + distance * math.sin(angle)
