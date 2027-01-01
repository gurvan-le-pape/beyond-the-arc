"""What the rules of basketball fix, by FIBA's. What is chosen here is in shared/settings.py."""

from typing import Literal

type Side = Literal["home", "away"]

OPPONENT: dict[Side, Side] = {"home": "away", "away": "home"}

ON_COURT = 5

# A side never has fewer here, whatever its fouls. By the rules, one that does loses by default.
ON_COURT_AT_LEAST = 2

# The next one sends the player off.
PLAYER_FOULS_ALLOWED = 4
SERIOUS_FOULS_ALLOWED = 1
# In a period. The next ones by the defence, away from a shot, give two free throws.
TEAM_FOULS_ALLOWED = 4

PERIODS = 4
PERIOD_SECONDS = 600
OVERTIME_SECONDS = 300
REGULATION_SECONDS = PERIODS * PERIOD_SECONDS


def seconds_through(period: int) -> int:
    """Of the game clock, from the start of the match to the end of this period."""
    overtimes = max(0, period - PERIODS)
    return min(period, PERIODS) * PERIOD_SECONDS + overtimes * OVERTIME_SECONDS


BREAK_SECONDS = 120
HALF_TIME_SECONDS = 900

SHOT_CLOCK = 24
SHOT_CLOCK_KEPT_BALL = 14

# A basket stops the game clock in the last two minutes of the fourth period and of overtimes.
LATE_SECONDS = 120

TIMEOUT_SECONDS = 60
# For each half, given at its first period. Those left are lost at its end.
TIMEOUTS_FROM_PERIOD = {1: 2, 3: 3}
# Of the second half's three, no more than these in the last two minutes of the fourth period.
TIMEOUTS_AT_THE_END = 2
TIMEOUTS_IN_OVERTIME = 1
