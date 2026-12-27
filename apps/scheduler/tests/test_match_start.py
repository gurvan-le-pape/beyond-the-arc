"""
Every match starts from a possession, whatever match was played before it: the
state machine's state belongs to each match, so there is nothing to carry over.
"""

import random

from tests.season_sample import ROSTER_SIZE, STARTS_AT, play_match, roster


def test_every_match_opens_on_a_possession():
    random.seed(5)

    for _ in range(40):
        match = play_match(roster(100), roster(100 + ROSTER_SIZE), STARTS_AT)

        first_play = next(
            e.event_type for e in match.events
            if e.event_type not in ("tip_off", "substitution")
        )
        # From a possession the first thing to happen is a shot or a dead ball.
        # Only a match opening in another state could start on a rebound, an
        # inbound or a free throw.
        assert first_play not in (
            "offensive_rebound", "defensive_rebound", "inbound", "free_throw_made", "free_throw_missed",
        )
