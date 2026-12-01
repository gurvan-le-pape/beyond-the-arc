"""
The game's state machine, as two draws from the tables in simulation.tuning.

Neither function keeps any state: the state a match is in belongs to the
match, and is passed in.
"""

import random

from simulation.tuning import GAME_STATES, TRANSITION_EVENTS


def next_state(state: str) -> str:
    """Draw the state that follows `state`, by GAME_STATES' weights."""
    transitions = GAME_STATES.get(state, {})
    if not transitions:
        raise ValueError(f"No transitions defined for state '{state}'.")

    total = sum(transitions.values())
    if total == 0:
        raise ValueError(f"Probabilities for state '{state}' sum to zero.")

    normalized = {k: v / total for k, v in transitions.items()}
    return random.choices(
        list(normalized.keys()),
        weights=list(normalized.values()),
        k=1,
    )[0]


def event_for(state: str, following: str) -> dict | None:
    """
    Draw the event that makes the transition from `state` to `following`, by
    TRANSITION_EVENTS' odds, resolving a category into one of its sub-events.
    None when that transition has no event.
    """
    events = TRANSITION_EVENTS.get(state, {}).get(following, [])
    if not events:
        return None

    def select_event(event_list: list[dict]) -> dict:
        selected = random.choices(
            event_list,
            weights=[e["odds"] for e in event_list],
            k=1,
        )[0]
        if "sub_events" in selected:
            return select_event(selected["sub_events"])
        return selected

    return select_event(events)
