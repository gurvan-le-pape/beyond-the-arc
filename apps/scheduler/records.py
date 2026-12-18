"""
The records the simulator produces and the generator persists: an event, a
player, and the result of simulating one match.

What an event type means (its points, the roles it names, whether it ends a
possession) is in `event_rules`; this module only says what the records hold.
"""

from dataclasses import dataclass, field
from datetime import datetime
from typing import NamedTuple


class Player(NamedTuple):
    """A rostered player, as the simulator needs one."""

    id: int
    position: str


class ShotLocation(NamedTuple):
    """Where a shot was taken, in metres on a FIBA half-court."""

    x: float
    y: float


@dataclass
class Event:
    """
    One thing that happened in a match.

    `player_roles` names the players involved by role (shooter, fouler,
    assister…); `event_rules.EVENT_PLAYER_ROLES` lists the roles each type
    takes. `occurred_at`, `period` and `clock_seconds` are set when the
    simulator places the event on the match clock: the instant, the 1-based
    period, and the whole seconds left in it. A field-goal attempt carries its `shot_location` and its
    `shot_category` ("two_int", "two_ext" or "three"); the category is not
    persisted, it is what the box score counts the attempt under. `team` is
    the side ("home" or "away") an event belongs to when no player does, as
    a timeout does; it is persisted as that side's team id.
    """

    event_type: str
    player_roles: dict[str, int] = field(default_factory=dict)
    occurred_at: datetime | None = None
    period: int | None = None
    clock_seconds: int | None = None
    shot_location: ShotLocation | None = None
    shot_category: str | None = None
    team: str | None = None


@dataclass
class SimulationResult:
    """One simulated match: its events in order, its score, when it ended and who played when."""

    events: list[Event]
    home_score: int
    away_score: int
    # The second the last period ended on: past GAME_DURATION after overtime.
    final_buzzer: int
    # Every player's stints on court, as (start, end) seconds.
    playtimes: dict[int, list[tuple[int, int]]]
