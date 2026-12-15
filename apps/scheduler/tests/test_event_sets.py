"""Every named event set in event_rules holds only known event types, and the
generator builds the details of each.

What the sets mean in play (who gets the ball after a turnover, a basket or a
rebound, how many free throws a foul gives) is checked on simulated matches
in test_possession.py.
"""

from event_rules import (
    AND_ONES,
    DEFENSIVE_FOULS,
    EVENT_PLAYER_ROLES,
    FIELD_GOALS_MADE,
    MISSED_SHOTS,
    POSSESSION_CHANGES,
    SHOOTING_FOULS,
)
from simulation.event_generator import EventGenerator


def test_every_named_event_is_a_known_event_type():
    for named in (AND_ONES, FIELD_GOALS_MADE, DEFENSIVE_FOULS, POSSESSION_CHANGES, SHOOTING_FOULS):
        assert named <= set(EVENT_PLAYER_ROLES)


def test_each_generated_event_type_has_one_detail_builder():
    builders = EventGenerator.__new__(EventGenerator)._detail_builders()
    groups = [AND_ONES, DEFENSIVE_FOULS, FIELD_GOALS_MADE, set(MISSED_SHOTS)]
    for group in groups:
        assert group <= set(builders)
    assert not (AND_ONES & FIELD_GOALS_MADE)
