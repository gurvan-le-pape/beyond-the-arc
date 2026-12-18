"""Every shot is placed on the court, in the zone of its category."""

import math
import random

import pytest

from event_rules import AND_ONES, MADE_SHOTS, MISSED_SHOTS, SHOT_CATEGORY_STAT_PREFIX
from generation.match_generator import STAT_COLUMNS, compute_box_score
from records import Event
from simulation.event_generator import EventGenerator, shot_zone
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster

RIM = (7.5, 1.575)
THREE_POINT_RADIUS = 6.75
# FIBA's restricted area: 4.9 m wide, centred on the rim, 5.8 m from the baseline.
PAINT_X = (7.5 - 2.45, 7.5 + 2.45)
PAINT_DEPTH = 5.8
COURT_WIDTH = 15.0
CORNER_LINE = 0.9
SHOT_EVENTS = set(MADE_SHOTS) | set(MISSED_SHOTS) | {"blocked_shot"}


def distance_from_rim(location: dict) -> float:
    return math.hypot(location.x - RIM[0], location.y - RIM[1])


@pytest.fixture(scope="module")
def sample_events():
    random.seed(11)
    generator = build_generator()
    events = []
    for index in range(50):
        result = generator.simulate(roster(index * 100), roster(index * 100 + ROSTER_SIZE), STARTS_AT)
        events.extend(result.events)
    return events


@pytest.mark.parametrize("event_type", sorted(AND_ONES))
def test_an_and_one_is_placed_in_its_own_zone(event_type):
    category = MADE_SHOTS[event_type][0]
    for _ in range(50):
        event = EventGenerator().generate_event(
            {"type": event_type}, [1], [2], "home"
        )
        distance = distance_from_rim(event.shot_location)

        if category == "three":
            assert distance >= THREE_POINT_RADIUS
        else:
            assert distance < THREE_POINT_RADIUS


def test_a_blocked_shot_counts_as_an_attempt_in_its_category():
    for category, prefix in SHOT_CATEGORY_STAT_PREFIX.items():
        blocked = Event("blocked_shot", {"blocked": 1, "blocker": 2}, shot_category=category)
        shooter = compute_box_score({1: [(0, 2400)]}, {2: [(0, 2400)]}, [blocked])["1"]
        attempts = {column: shooter[column] for column in STAT_COLUMNS if column.endswith("_attempted")}

        assert attempts[f"{prefix}_attempted"] == 1, category
        assert sum(attempts.values()) == 1, category


def in_paint(location) -> bool:
    return PAINT_X[0] <= location.x <= PAINT_X[1] and location.y <= PAINT_DEPTH


def beyond_the_three_point_line(location) -> bool:
    """
    FIBA's line: straight, 0.9 m in from each sideline, from the baseline up to
    where it meets the 6.75 m arc; the arc above that. A point on the arc is a
    three, as the shot chart counts it.
    """
    corner_top = RIM[1] + math.sqrt(THREE_POINT_RADIUS**2 - (RIM[0] - CORNER_LINE) ** 2)
    if location.y < corner_top:
        return location.x < CORNER_LINE or location.x > COURT_WIDTH - CORNER_LINE
    return distance_from_rim(location) >= THREE_POINT_RADIUS


def in_zone(location, category: str) -> bool:
    """Whether `location` is inside `category`'s zone; the paint's line is in the paint."""
    if category == "three":
        return beyond_the_three_point_line(location)
    if category == "two_int":
        return in_paint(location)
    return not beyond_the_three_point_line(location) and not in_paint(location)


def category_of(event) -> str:
    """The category a shot event's type says it is."""
    if event.event_type in MADE_SHOTS:
        return MADE_SHOTS[event.event_type][0]
    if event.event_type in MISSED_SHOTS:
        return MISSED_SHOTS[event.event_type]
    return event.shot_category  # a blocked shot carries the category of the shot it stopped


def test_every_field_goal_attempt_lies_in_the_zone_of_its_category(sample_events):
    shots = [e for e in sample_events if e.event_type in SHOT_EVENTS]
    misplaced = [
        (e.event_type, e.shot_location)
        for e in shots
        if not in_zone(e.shot_location, category_of(e))
    ]

    assert {category_of(e) for e in shots} == {"two_int", "two_ext", "three"}
    assert misplaced == []


def test_an_assist_comes_from_a_teammate_other_than_the_shooter(sample_events):
    # The fixture's teams are 12 consecutive ids, home first, from a multiple of 100.
    def team(player_id: int) -> tuple[int, bool]:
        return player_id // 100, player_id % 100 < ROSTER_SIZE

    assisted = [e for e in sample_events if "assister" in e.player_roles]
    wrong = [
        e.player_roles
        for e in assisted
        if e.player_roles["assister"] == e.player_roles["shooter"]
        or team(e.player_roles["assister"]) != team(e.player_roles["shooter"])
    ]

    assert len(assisted) > 1_000
    assert wrong == []


def test_a_shot_s_category_reads_back_from_its_location():
    # The live engine stores a shot's location but not its category, and reads
    # the category back from the location to count a blocked shot.
    random.seed(5)
    generator = EventGenerator()
    for category in ("three", "two_int", "two_ext"):
        for _ in range(2000):
            assert shot_zone(generator.generate_shot_location(category)) == category
