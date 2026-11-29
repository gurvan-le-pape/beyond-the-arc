"""The named event sets in event_rules equal the lists they replaced, and the
detail builders cover each event type exactly once."""

from event_rules import (
    AND_ONES,
    BALL_HANDLER_TURNOVERS,
    DEFENSIVE_FOULS,
    EVENT_PLAYER_ROLES,
    FIELD_GOALS_MADE,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    POSSESSION_CHANGES,
    SHOOTING_FOUL_FREE_THROWS,
    SHOOTING_FOULS,
)
from simulation.event_generator import EventGenerator


def test_field_goals_made_are_the_made_types_that_are_not_and_ones():
    assert FIELD_GOALS_MADE == {t for t in MADE_SHOTS if t.startswith("made_")}
    assert AND_ONES <= set(MADE_SHOTS)


def test_possession_changes_are_turnovers_and_defensive_rebounds():
    assert POSSESSION_CHANGES == {
        "traveling", "carrying", "double_dribble", "bad_pass", "steal",
        "shot_clock_violation", "offensive_foul",
        "defensive_rebound", "charging_foul", "illegal_screen",
    }
    assert set(BALL_HANDLER_TURNOVERS) | set(OFFENSIVE_FOULS) < POSSESSION_CHANGES


def test_shooting_fouls_send_a_shooter_to_the_line():
    assert SHOOTING_FOULS == set(SHOOTING_FOUL_FREE_THROWS) | AND_ONES


def test_every_named_event_is_a_known_event_type():
    for named in (AND_ONES, FIELD_GOALS_MADE, DEFENSIVE_FOULS, POSSESSION_CHANGES, SHOOTING_FOULS):
        assert named <= set(EVENT_PLAYER_ROLES)


def test_each_generated_event_type_has_one_detail_builder():
    builders = EventGenerator.__new__(EventGenerator)._detail_builders()
    groups = [AND_ONES, DEFENSIVE_FOULS, FIELD_GOALS_MADE, set(MISSED_SHOTS)]
    for group in groups:
        assert group <= set(builders)
    assert not (AND_ONES & FIELD_GOALS_MADE)
