"""The state machine's two draws: the next state, and the event that gets there."""

import random

import pytest

from simulation import state_machine
from simulation.tuning import GAME_STATES, TRANSITION_EVENTS


def leaves(events: list[dict]) -> set[str]:
    """Every event type a list can resolve to, through its categories."""
    found: set[str] = set()
    for event in events:
        if "sub_events" in event:
            found |= leaves(event["sub_events"])
        else:
            found.add(event["type"])
    return found


def test_the_next_state_is_one_the_table_allows():
    random.seed(3)
    for state, transitions in GAME_STATES.items():
        for _ in range(50):
            assert state_machine.next_state(state) in transitions


def test_a_state_with_one_way_out_always_takes_it():
    assert {state_machine.next_state("rebound") for _ in range(20)} == {"possession"}


def test_an_unknown_state_is_an_error():
    with pytest.raises(ValueError, match="kickoff"):
        state_machine.next_state("kickoff")


def test_a_transition_without_events_draws_none():
    assert state_machine.event_for("possession", "shot_attempt") is None


def test_an_event_is_drawn_down_to_a_single_type():
    random.seed(3)
    allowed = leaves(TRANSITION_EVENTS["shot_attempt"]["possession"])
    for _ in range(200):
        event = state_machine.event_for("shot_attempt", "possession")
        assert "sub_events" not in event
        assert event["type"] in allowed
