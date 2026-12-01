"""
Every simulated match starts from a possession.

A worker process keeps one MatchSimulator for all the matches it plays, so
nothing about the match before may decide how the next one opens. The state
machine's state belongs to each match, so there is nothing to carry over.
"""

import random
from datetime import datetime, timezone

from tests.season_sample import ROSTER_SIZE, build_generator, roster

STARTS_AT = datetime(2026, 1, 10, 20, 0, tzinfo=timezone.utc)


def test_every_match_a_simulator_plays_opens_on_a_possession():
    random.seed(5)
    generator = build_generator()

    for _ in range(40):
        match = generator.simulate(roster(100), roster(100 + ROSTER_SIZE), STARTS_AT)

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
