"""
A match rebuilt from its stored events (ADR 0008): after a restart the engine
folds each live match's events back into its state and plays on.

The rebuilt match must agree with the one that wrote the events on everything
the events determine, finish the same way when it was already over, and play
on to a valid end when it was not.
"""

import math
import random
from datetime import timedelta

from hypothesis import given, settings
from hypothesis import strategies as st

from records import Event
from simulation.match_simulator import LiveMatch
from tests.season_sample import ROSTER_SIZE, STARTS_AT, roster

HOME, AWAY = roster(0), roster(ROSTER_SIZE)


def stored(events: list[Event]) -> list[Event]:
    """The events as the engine reads them back: what the database keeps, and nothing else."""
    return [
        Event(
            e.event_type,
            dict(e.player_roles),
            occurred_at=e.occurred_at,
            period=e.period,
            clock_seconds=e.clock_seconds,
            team=e.team,
        )
        for e in events
    ]


def state(match: LiveMatch) -> dict:
    """What a match's events determine. Not its game clock, which runs on after its last event."""
    coaches = {
        side: (list(c.on_court), {p: list(s) for p, s in c._stints.items()}, dict(c._stint_start))
        for side, c in match.coaches.items()
    }
    return {
        "score": dict(match.score),
        "period": match.period,
        "finished": match.finished,
        "possession": match.possession,
        "tip_off_winner": match.tip_off_winner,
        "timeouts": dict(match.timeouts),
        "run": dict(match.run),
        "free_throws": dict(match._free_throws) if match._free_throws else None,
        "coaches": coaches,
    }


@settings(max_examples=60, deadline=None)
@given(seed=st.integers(0, 10_000))
def test_a_finished_match_rebuilds_to_the_same_result(seed):
    random.seed(seed)
    played = LiveMatch(HOME, AWAY, STARTS_AT)
    played.advance(math.inf)

    rebuilt = LiveMatch.resume(HOME, AWAY, STARTS_AT, stored(played.events))

    assert rebuilt.finished
    original, again = played.result(), rebuilt.result()
    assert (again.home_score, again.away_score, again.final_buzzer) == (
        original.home_score,
        original.away_score,
        original.final_buzzer,
    )
    assert again.playtimes == original.playtimes


@settings(max_examples=150, deadline=None)
@given(seed=st.integers(0, 10_000), wall=st.integers(0, 6000))
def test_a_match_cut_anywhere_rebuilds_to_the_state_after_its_last_event(seed, wall):
    random.seed(seed)
    played = LiveMatch(HOME, AWAY, STARTS_AT)
    cut = STARTS_AT + timedelta(seconds=wall)
    events, snapshot = [], None
    while not played.finished:
        new = played.advance(played.wall)
        if any(e.occurred_at > cut for e in new):
            break
        if new:
            events, snapshot = list(played.events), state(played)
    if snapshot is None:
        return

    rebuilt = LiveMatch.resume(HOME, AWAY, STARTS_AT, stored(events))

    assert state(rebuilt) == snapshot


@settings(max_examples=80, deadline=None)
@given(seed=st.integers(0, 10_000), wall=st.integers(1, 5000), down=st.integers(0, 3600))
def test_a_rebuilt_match_plays_on_to_a_valid_end_after_a_pause(seed, wall, down):
    random.seed(seed)
    played = LiveMatch(HOME, AWAY, STARTS_AT)
    played.advance(wall)
    if played.finished or not played.events:
        return
    kept = stored(played.events)

    rebuilt = LiveMatch.resume(HOME, AWAY, STARTS_AT, kept)
    rebuilt.stop_until(wall + down)
    later = rebuilt.advance(math.inf)

    assert rebuilt.finished
    assert all(e.occurred_at >= STARTS_AT + timedelta(seconds=wall + down) for e in later)
    whole = kept + later
    assert [e.occurred_at for e in whole] == sorted(e.occurred_at for e in whole)
    assert all(0 <= e.clock_seconds <= 600 for e in whole)
    result = rebuilt.result()
    assert result.home_score != result.away_score
