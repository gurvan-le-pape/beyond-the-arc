"""The records the simulator produces: what an event and a player carry."""

import random
from datetime import datetime, timezone
from unittest.mock import MagicMock

from db.repositories import team_repository
from event_rules import MADE_SHOTS, MISSED_SHOTS
from records import Event, Player, SimulationResult
from tests.season_sample import ROSTER_SIZE, build_generator, roster

STARTS_AT = datetime(2026, 1, 10, 20, 0, tzinfo=timezone.utc)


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


def test_a_team_s_players_are_read_as_id_and_position():
    cursor = MagicMock()
    cursor.fetchall.return_value = [(4, "PG"), (9, "C")]

    players = team_repository.fetch_players_for_team(cursor, 12)

    assert players == [Player(4, "PG"), Player(9, "C")]
    sql, params = cursor.execute.call_args.args
    assert sql.startswith("SELECT id, position FROM players")
    assert params == (12,)
