"""The records the simulator produces: what an event and a player carry."""

import random

from event_rules import MADE_SHOTS, MISSED_SHOTS
from records import Event, SimulationResult
from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster


def simulated_events() -> list[Event]:
    random.seed(5)
    generator = build_generator()
    events: list[Event] = []
    for index in range(10):
        home, away = roster(index * 100), roster(index * 100 + ROSTER_SIZE)
        events += generator.simulate(home, away, STARTS_AT).events
    return events


def test_every_field_goal_attempt_carries_the_category_of_its_type():
    events = simulated_events()
    shots = [e for e in events if e.event_type in MADE_SHOTS or e.event_type in MISSED_SHOTS]

    assert shots
    for event in shots:
        expected = MADE_SHOTS[event.event_type][0] if event.event_type in MADE_SHOTS else MISSED_SHOTS[event.event_type]
        assert event.shot_category == expected, event.event_type
        assert event.shot_location is not None, event.event_type


def test_only_shots_carry_a_category_or_a_location():
    for event in simulated_events():
        is_shot = event.event_type in MADE_SHOTS or event.event_type in MISSED_SHOTS or event.event_type == "blocked_shot"
        assert (event.shot_category is not None) == is_shot, event.event_type
        assert (event.shot_location is not None) == is_shot, event.event_type


def test_every_event_is_placed_on_the_match_clock():
    assert all(event.occurred_at is not None for event in simulated_events())


def test_a_simulation_returns_its_events_score_and_final_buzzer():
    random.seed(5)
    simulator = build_generator().simulator
    home, away = roster(0), roster(ROSTER_SIZE)
    playtimes = {p.id: [(0, 2400)] for p in home[:5]}, {p.id: [(0, 2400)] for p in away[:5]}

    result = simulator.simulate_match(*playtimes, STARTS_AT)

    assert isinstance(result, SimulationResult)
    assert result.home_score != result.away_score
    assert result.final_buzzer >= 2400
    assert result.events[-1].event_type == "quarter_end"

