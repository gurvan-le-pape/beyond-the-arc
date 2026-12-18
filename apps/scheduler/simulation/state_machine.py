"""
The game's state machine, as two draws from the tables in simulation.tuning.

Neither function keeps any state: the state a match is in belongs to the
match, and is passed in.
"""

import random

from simulation.tuning import GAME_STATES, TRANSITION_EVENTS


def _leaves(events: list[dict]):
    for event in events:
        if "sub_events" in event:
            yield from _leaves(event["sub_events"])
        else:
            yield event["type"]


def _state_after() -> dict[str, str]:
    after: dict[str, str] = {"shot_clock_violation": "dead_ball"}
    for transitions in TRANSITION_EVENTS.values():
        for following, events in transitions.items():
            for event_type in _leaves(events):
                if after.setdefault(event_type, following) != following:
                    raise ValueError(f"{event_type} leads to two states.")
    return after


# The state the draw went to when it emitted each event type, before the
# event's own rules (a turnover, a foul's free throws) apply: one per type, so
# a stored event says which transition produced it. A shot clock violation is
# called outside the draw, into `dead_ball`.
STATE_AFTER: dict[str, str] = _state_after()


def next_state(state: str) -> str:
    """Draw the state that follows `state`, by GAME_STATES' weights."""
    transitions = GAME_STATES.get(state)
    if not transitions:
        raise ValueError(f"No transitions defined for state '{state}'.")
    return random.choices(list(transitions), weights=list(transitions.values()))[0]


def event_for(state: str, following: str) -> dict | None:
    """
    Draw the event that makes the transition from `state` to `following`, by
    TRANSITION_EVENTS' weights, resolving a category into one of its sub-events.
    None when that transition has no event.
    """
    events = TRANSITION_EVENTS.get(state, {}).get(following, [])
    if not events:
        return None

    def select_event(event_list: list[dict]) -> dict:
        selected = random.choices(
            event_list,
            weights=[e["weight"] for e in event_list],
            k=1,
        )[0]
        if "sub_events" in selected:
            return select_event(selected["sub_events"])
        return selected

    return select_event(events)
