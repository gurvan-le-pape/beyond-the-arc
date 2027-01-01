"""What the rules of basketball fix, by FIBA's. What is chosen here is in shared/settings.py."""

from typing import Literal

type Side = Literal["home", "away"]

OPPONENT: dict[Side, Side] = {"home": "away", "away": "home"}

ON_COURT = 5

PERIODS = 4
PERIOD_SECONDS = 600
OVERTIME_SECONDS = 300
REGULATION_SECONDS = PERIODS * PERIOD_SECONDS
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
