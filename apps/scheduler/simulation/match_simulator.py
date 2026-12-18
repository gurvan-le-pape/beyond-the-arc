"""
Simulates one match as a sequence of events, driven by the tables in simulation.tuning.

One possession, walked through. The match is always in one of four states,
and each tick draws the next one; an event, if the transition has one, is
emitted on the way there:

1. `possession` (POSSESSION_SECONDS): the offence brings the ball up. It
   goes on to `shot_attempt` with no event, or to `dead_ball` with a
   turnover or a foul.
2. `shot_attempt` (SHOT_SECONDS): the shot itself is emitted on the way
   out, and where it goes says how it ended. A missed or blocked shot goes
   to `rebound`; a made one to `possession`, for the other team; a shooting
   foul to `dead_ball`, after its free throws.
3. `rebound` (REBOUND_SECONDS): an offensive or a defensive rebound, then
   `possession` for whichever side got it.
4. `dead_ball`: an inbound, then `possession`.

The shot clock runs through all of it: when it reaches 0 the offence is
called for a shot clock violation instead.
"""

import math
import random
from datetime import datetime, timedelta

from event_rules import (
    AND_ONE_FREE_THROWS,
    DEFENSIVE_FOULS,
    FIELD_GOALS_MADE,
    MADE_SHOTS,
    MISSED_SHOTS,
    POSSESSION_CHANGES,
    SHOOTING_FOUL_FREE_THROWS,
    SHOOTING_FOULS,
)
from records import Event, Player, SimulationResult
from simulation import state_machine
from simulation.coach import Coach
from simulation.event_generator import EventGenerator
from simulation.tuning import (
    FREE_THROW_PCT,
    POSSESSION_SECONDS,
    REBOUND_SECONDS,
    SHOT_CLOCK_RESERVE,
    SHOT_SECONDS,
)

# FIBA shot clock: 24 s for a new possession, 14 s after an offensive rebound.
SHOT_CLOCK = 24
SHOT_CLOCK_AFTER_OFFENSIVE_REBOUND = 14


# The backend reads the period from an event's time with the same lengths, and
# match-period.spec.ts compares them: keep them plain numbers.
QUARTER_LENGTH = 600  # 10 minutes in seconds
QUARTERS = 4
GAME_DURATION = QUARTER_LENGTH * QUARTERS
OVERTIME_LENGTH = 300  # 5 minutes in seconds



class LiveMatch:
    """
    One match, played forward on request: `advance(second)` plays it up to that
    second of game time and returns what happened since the last call. The
    match knows nothing of what comes after the last second it was advanced
    to: every draw that decides an event is made when that event happens.

    Advancing in steps or in one go makes the same random draws in the same
    order, so with the same seed the two give the same match.
    """

    def __init__(self, home: list[Player], away: list[Player], starts_at: datetime) -> None:
        self.starts_at = starts_at
        # Builds this match's events, knowing its players' positions.
        self.generator = EventGenerator({player.id: player.position for player in home + away})
        self.coaches = {"home": Coach(home), "away": Coach(away)}
        self.events: list[Event] = []
        self.score = {"home": 0, "away": 0}
        self.possession: str | None = None
        self.tip_off_winner: str | None = None
        # Where the state machine is: every period opens on a possession.
        self.state = "possession"
        self.shot_clock = SHOT_CLOCK
        self.time = 0
        # 0 before tip-off, then 1-4 for the quarters, 5, 6, … for overtime.
        self.period = 0
        self.finished = False
        self._last_event_second = -1
        self._milliseconds = 0

    @property
    def buzzer(self) -> int:
        """The second the current period ends on."""
        if self.period <= QUARTERS:
            return self.period * QUARTER_LENGTH
        return GAME_DURATION + (self.period - QUARTERS) * OVERTIME_LENGTH

    def advance(self, until: float) -> list[Event]:
        """
        Play every tick that starts at or before game second `until`, and close
        every period whose buzzer is at or before it. Returns the events this
        produced, each at a second no later than `until`.
        """
        first_new = len(self.events)
        if self.period == 0 and until >= 0:
            self._tip_off()
        while not self.finished:
            if self.time >= self.buzzer:
                if self.buzzer > until:
                    break
                # Changes due before the buzzer happen in the period; one on
                # the buzzer itself comes after it, in the break.
                self._substitute(self.buzzer - 1)
                self._end_period()
            elif self.time > until:
                break
            else:
                self._substitute(self.time)
                self._play_tick()
        return self.events[first_new:]

    def result(self) -> SimulationResult:
        """The finished match: its events, score, final buzzer and each player's stints."""
        if not self.finished:
            raise RuntimeError("The match is not over.")
        final_buzzer = self.buzzer
        playtimes = {**self.coaches["home"].playtimes(final_buzzer), **self.coaches["away"].playtimes(final_buzzer)}
        return SimulationResult(self.events, self.score["home"], self.score["away"], final_buzzer, playtimes)

    # ------------------------------------------------------------------
    # Periods
    # ------------------------------------------------------------------

    def _tip_off(self) -> None:
        self.period = 1
        tip_off_winner = random.choice(["home", "away"])
        self.possession = tip_off_winner
        self.tip_off_winner = tip_off_winner
        home, away = self.coaches["home"].on_court, self.coaches["away"].on_court
        if not (home and away):
            return

        tip_off_player = self.generator.pick(list(home if tip_off_winner == "home" else away), "rebound")
        self._add_event(Event("tip_off", {"winner": tip_off_player}), 0)
        self.time += 1

    def _end_period(self) -> None:
        """
        Close a quarter or an overtime period on its buzzer, whatever was in play,
        then open the next one or end the match.

        The last tick of a period can overshoot the buzzer by up to a
        possession's length; nothing is emitted in that overshoot, since no tick
        starts after the buzzer. Play resumes one second after the buzzer, so
        every event of a period lies in (start, buzzer].

        Overtime follows a level score at the end of regulation or of an
        overtime, played by the fives on court at the final buzzer. A side with
        nobody on court cannot play it: the match then ends level, and the
        `no_draws_allowed` constraint rejects it, so the scheduler rolls it back
        and logs it.
        """
        buzzer = self.buzzer
        self._add_event(Event("quarter_end"), buzzer)
        self.time = buzzer + 1
        level = self.score["home"] == self.score["away"]
        can_play_on = bool(self.coaches["home"].on_court and self.coaches["away"].on_court)
        if self.period >= QUARTERS and not (level and can_play_on):
            self.finished = True
            return
        self.period += 1
        self._start_period()

    def _start_period(self) -> None:
        """
        Open every period after the first with a fresh possession, by the
        alternating-possession arrow.

        FIBA gives the first alternating possession to the team that lost the
        tip-off, so the tip-off loser starts the even periods and the winner
        the odd ones — overtime periods 5, 6, … included.
        """
        loser = "away" if self.tip_off_winner == "home" else "home"
        self.possession = self.tip_off_winner if self.period % 2 == 1 else loser
        self.shot_clock = SHOT_CLOCK
        self.state = "possession"

    def _substitute(self, second: int) -> None:
        """Make the substitutions both coaches have due up to `second`, each as an event at its time."""
        made = self.coaches["home"].substitutions_until(second) + self.coaches["away"].substitutions_until(second)
        for change in sorted(made, key=lambda c: c["time"]):
            self._add_event(
                Event(
                    "substitution",
                    {"exiting_player": change["exiting_player"], "entering_player": change["entering_player"]},
                ),
                change["time"],
            )

    # ------------------------------------------------------------------
    # Play
    # ------------------------------------------------------------------

    def _add_event(self, event: Event, second: int) -> Event:
        """
        Place an event at game second `second`: on the clock of the current
        period, and in time a millisecond apart from others in that second.
        """
        if second != self._last_event_second:
            self._milliseconds = 0
            self._last_event_second = second
        else:
            self._milliseconds += 1
        event.occurred_at = self.starts_at + timedelta(seconds=second, milliseconds=self._milliseconds)
        event.period = self.period
        event.clock_seconds = self.buzzer - second
        self.events.append(event)
        return event

    def _switch_possession(self) -> None:
        self.possession = "away" if self.possession == "home" else "home"

    def _turn_over(self) -> None:
        """The other team gets the ball on a fresh shot clock."""
        self.shot_clock = SHOT_CLOCK
        self._switch_possession()

    def _play_tick(self) -> None:
        """Move the game from its current state to the next, emitting that transition's event."""
        home_list, away_list = list(self.coaches["home"].on_court), list(self.coaches["away"].on_court)
        if not home_list or not away_list:
            self.time += 1
            return

        if self.shot_clock == 0:
            violation = self.generator.generate_event(
                {"type": "shot_clock_violation"}, home_list, away_list, self.possession
            )
            self.state = self._apply_event(violation, "dead_ball")
            return

        next_state = state_machine.next_state(self.state)
        # None: the transition happens with no event, like bringing the ball up.
        drawn = state_machine.event_for(self.state, next_state)
        if drawn is not None:
            event = self.generator.generate_event(drawn, home_list, away_list, self.possession)
            next_state = self._apply_event(event, next_state)
        self.state = next_state

        time_spent = min(_time_spent_for_state(next_state, self.shot_clock), self.shot_clock)
        self.time += time_spent
        self.shot_clock -= time_spent

    def _apply_event(self, event: Event, next_state: str) -> str:
        """Record an event, score it, shoot its free throws, and return the state that follows it."""
        self._add_event(event, self.time)
        event_type = event.event_type

        if event_type in MADE_SHOTS:
            self.score[self.possession] += MADE_SHOTS[event_type][1]
        elif event_type == "free_throw_made":
            self.score[self.possession] += 1

        last_ft_made = None
        shooter_id = event.player_roles.get("shooter")
        num_free_throws = SHOOTING_FOUL_FREE_THROWS.get(event_type, AND_ONE_FREE_THROWS.get(event_type, 0))
        if num_free_throws > 0 and shooter_id is not None:
            last_ft_made = self._shoot_free_throws(shooter_id, num_free_throws)

        return self._next_state_after(event_type, last_ft_made, next_state)

    def _next_state_after(self, event_type: str, last_ft_made: bool | None, next_state: str) -> str:
        """
        The state play goes to after an event, and who has the ball on what
        shot clock. `next_state` is the state machine's draw, which a turnover
        or a made basket keeps; a shooting foul overrides it, by whether its
        last free throw went in (`last_ft_made`).
        """
        if event_type in POSSESSION_CHANGES or event_type in FIELD_GOALS_MADE:
            self._turn_over()
        elif event_type in MISSED_SHOTS:
            # The ball hit the rim: the rebound decides the next clock.
            self.shot_clock = SHOT_CLOCK
        elif event_type == "offensive_rebound":
            self.shot_clock = SHOT_CLOCK_AFTER_OFFENSIVE_REBOUND
        elif event_type in DEFENSIVE_FOULS:
            self.shot_clock = max(SHOT_CLOCK_AFTER_OFFENSIVE_REBOUND, self.shot_clock)
        elif event_type in {"technical_foul", "inbound"}:
            self.shot_clock = SHOT_CLOCK
        elif event_type in SHOOTING_FOULS:
            if last_ft_made is False:
                # A missed last free throw hit the rim, like a missed shot.
                self.shot_clock = SHOT_CLOCK
                return "rebound"
            self._switch_possession()
            return "dead_ball"
        return next_state

    def _shoot_free_throws(self, shooter_id: int, count: int) -> bool:
        """Shoot `count` (at least 1) free throws, recording and scoring each; return whether the last went in."""
        for _ in range(count):
            made = random.random() < FREE_THROW_PCT
            self._add_event(Event("free_throw_made" if made else "free_throw_missed", {"shooter": shooter_id}), self.time)
            if made:
                self.score[self.possession] += 1
        return made


def _time_spent_for_state(next_state: str, possession_clock: int) -> int:
    """
    Random ticks the game clock advances for the state just entered.

    A possession takes POSSESSION_SECONDS on a full clock. With less left,
    the offence plays to the clock and keeps SHOT_CLOCK_RESERVE: the shot
    attempt that follows takes SHOT_SECONDS, and the shot itself is only
    emitted on the tick after it, so the clock must still be running then. A
    clock that does reach 0 is the only source of a `shot_clock_violation`,
    in `_play_tick`.
    """
    if next_state == "possession":
        latest = max(1, possession_clock - SHOT_CLOCK_RESERVE)
        shortest, longest = POSSESSION_SECONDS
        return random.randint(min(shortest, latest), min(longest, latest))
    elif next_state == "shot_attempt":
        return random.randint(*SHOT_SECONDS)
    elif next_state == "rebound":
        return random.randint(*REBOUND_SECONDS)
    else:  # dead_ball
        return 0


class MatchSimulator:
    """Plays a whole match at once: what the batch scheduler does with a due match."""

    def simulate_match(self, home: list[Player], away: list[Player], starts_at: datetime) -> SimulationResult:
        match = LiveMatch(home, away, starts_at)
        match.advance(math.inf)
        return match.result()
