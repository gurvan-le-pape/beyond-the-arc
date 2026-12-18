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
    DEAD_BALL_STOPPAGE_SECONDS,
    FREE_THROW_PCT,
    FREE_THROW_SECONDS,
    HALF_TIME_SECONDS,
    LATE_BASKET_STOPPAGE_SECONDS,
    LATE_GAME_SECONDS,
    OVERTIME_TIMEOUTS,
    POSSESSION_SECONDS,
    QUARTER_BREAK_SECONDS,
    REBOUND_SECONDS,
    SHOT_CLOCK_RESERVE,
    SHOT_SECONDS,
    TIMEOUT_CALL_CHANCE,
    TIMEOUT_RUN,
    TIMEOUT_SECONDS,
    TIMEOUTS_PER_PERIOD_START,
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
    second of wall-clock time since tip-off and returns what happened since the
    last call. The match knows nothing of what comes after the last second it
    was advanced to: every draw that decides an event is made when that event
    happens.

    Two clocks run. `time` is the game clock, which stops on every whistle,
    every free throw, every timeout and, late in a period, every made basket;
    `wall` is the
    time since tip-off, which runs on through stoppages and breaks. An event
    is placed on both: `occurred_at` from the wall clock, `period` and
    `clock_seconds` from the game clock.

    Advancing in steps or in one go makes the same random draws in the same
    order, so with the same seed the two give the same match.

    Each step splits in two: a random decision (`_tip_off`, `_play_tick`,
    `_consider_timeout`…), then a `_record_*` method that applies what was
    decided and draws nothing. `resume` rebuilds a match from its stored
    events through those same `_record_*` methods.
    """

    def __init__(self, home: list[Player], away: list[Player], starts_at: datetime) -> None:
        self.starts_at = starts_at
        # Builds this match's events, knowing its players' positions.
        self.generator = EventGenerator({player.id: player.position for player in home + away})
        self.coaches = {"home": Coach(home), "away": Coach(away)}
        self.events: list[Event] = []
        self.score = {"home": 0, "away": 0}
        # Points each side has scored since the other last scored or called
        # a timeout, and the timeouts each side has left.
        self.run = {"home": 0, "away": 0}
        self.timeouts = {"home": 0, "away": 0}
        self.possession: str | None = None
        self.tip_off_winner: str | None = None
        # Where the state machine is: every period opens on a possession.
        self.state = "possession"
        self.shot_clock = SHOT_CLOCK
        self.time = 0
        self.wall = 0
        # 0 before tip-off, then 1-4 for the quarters, 5, 6, … for overtime.
        self.period = 0
        self.finished = False
        # The free throws a foul awarded and not yet shot: each is shot on a
        # tick of its own, when the wall clock reaches it.
        self._free_throws: dict | None = None
        self._last_event_second = -1
        self._milliseconds = 0

    @classmethod
    def resume(cls, home: list[Player], away: list[Player], starts_at: datetime, events: list[Event]) -> LiveMatch:
        """
        Rebuild a match from the events it has stored, to play on from its last
        one (ADR 0008): the score, the period and the game clock, who is on
        court and for how long, the timeouts left, the free throws still to
        shoot, and who has the ball.

        The starting fives are not stored: they are the coaches' choice from
        the rosters, which no match changes. Not rebuilt are what happened
        after the last event, such as a possession half brought up, and the
        random generator's state: play resumes from the last event, with fresh
        draws.
        """
        match = cls(home, away, starts_at)
        for event in events:
            match._replay(event)
        for coach in match.coaches.values():
            coach.look_again_after(match.time)
        return match

    def stop_until(self, wall: float) -> None:
        """
        Stop play until wall second `wall`, with the game clock standing: how a
        match resumed after the engine was down picks up where its last event
        left it, rather than playing the time nobody saw (ADR 0008).
        """
        self.wall = max(self.wall, math.floor(wall))

    @property
    def buzzer(self) -> int:
        """The second the current period ends on."""
        if self.period <= QUARTERS:
            return self.period * QUARTER_LENGTH
        return GAME_DURATION + (self.period - QUARTERS) * OVERTIME_LENGTH

    def advance(self, until: float) -> list[Event]:
        """
        Play every tick that starts at or before wall second `until`, and close
        every period whose buzzer sounds at or before it. Returns the events
        this produced, each at a wall second no later than `until`.
        """
        first_new = len(self.events)
        if self.period == 0 and until >= 0:
            self._tip_off()
        while not self.finished:
            if self.time >= self.buzzer:
                # The last tick ran the game clock past the buzzer; the wall
                # clock ran with it, so the buzzer sounded that much earlier.
                buzzer_wall = self.wall - (self.time - self.buzzer)
                if buzzer_wall > until:
                    break
                self._end_period(buzzer_wall)
            elif self.wall > until:
                break
            else:
                self._substitute()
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
        tip_off_winner = random.choice(["home", "away"])
        self._record_tip_off(tip_off_winner)
        home, away = self.coaches["home"].on_court, self.coaches["away"].on_court
        if not (home and away):
            return

        tip_off_player = self.generator.pick(list(home if tip_off_winner == "home" else away), "rebound")
        self._add_event(Event("tip_off", {"winner": tip_off_player}))
        self.time += 1
        self.wall += 1

    def _record_tip_off(self, winner: str) -> None:
        self.period = 1
        self._grant_timeouts()
        self.possession = winner
        self.tip_off_winner = winner

    def _end_period(self, buzzer_wall: int) -> None:
        """
        Close a quarter or an overtime period on its buzzer, whatever was in play,
        then open the next one or end the match.

        The last tick of a period can overshoot the buzzer by up to a
        possession's length; nothing is emitted in that overshoot, since no tick
        starts after the buzzer. Play resumes one second of game time after the
        buzzer, so every event of a period lies in (start, buzzer], once the
        break is over: half-time after the second quarter, a shorter break
        after the others and before each overtime.

        Overtime follows a level score at the end of regulation or of an
        overtime, played by the fives on court at the final buzzer. A side with
        nobody on court cannot play it: the match then ends level, and the
        `no_draws_allowed` constraint rejects it, so the scheduler rolls it back
        and logs it.
        """
        self.time, self.wall = self.buzzer, buzzer_wall
        self._add_event(Event("quarter_end"))
        self._close_period()

    def _close_period(self) -> None:
        """Start the break after the buzzer the match is on, then the next period, or end the match."""
        buzzer, buzzer_wall = self.buzzer, self.wall
        break_seconds = HALF_TIME_SECONDS if self.period == QUARTERS // 2 else QUARTER_BREAK_SECONDS
        self.time = buzzer + 1
        self.wall = buzzer_wall + break_seconds + 1
        level = self.score["home"] == self.score["away"]
        can_play_on = bool(self.coaches["home"].on_court and self.coaches["away"].on_court)
        if self.period >= QUARTERS and not (level and can_play_on):
            self.finished = True
            self.time, self.wall = buzzer, buzzer_wall
            return
        self.period += 1
        self._grant_timeouts()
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

    def _grant_timeouts(self) -> None:
        """Give each side the timeouts FIBA allows from this period: per half, then one per overtime."""
        if self.period > QUARTERS:
            granted = OVERTIME_TIMEOUTS
        else:
            granted = TIMEOUTS_PER_PERIOD_START.get(self.period)
        if granted is not None:
            self.timeouts = {"home": granted, "away": granted}

    def _consider_timeout(self) -> None:
        """
        After a made basket, the side that conceded it, which has the ball,
        may stop the other's run with a timeout: the event names that side,
        and the wall clock runs on a minute with the game clock stopped.
        """
        caller = self.possession
        scorer = "away" if caller == "home" else "home"
        if self.run[scorer] < TIMEOUT_RUN or not self.timeouts[caller]:
            return
        if random.random() >= TIMEOUT_CALL_CHANCE:
            return
        self._add_event(Event("timeout", team=caller))
        self._record_timeout(caller)

    def _record_timeout(self, caller: str) -> None:
        """Spend one of `caller`'s timeouts: the run it answers ends, and play stops a minute."""
        self.timeouts[caller] -= 1
        self.run["away" if caller == "home" else "home"] = 0
        self.wall += TIMEOUT_SECONDS

    def _score(self, points: int) -> None:
        """Put points on the board for the side with the ball, ending the other side's run."""
        scorer = self.possession
        self.score[scorer] += points
        self.run[scorer] += points
        self.run["away" if scorer == "home" else "home"] = 0

    def _substitute(self) -> None:
        """Make the substitutions either coach has due by now, each as an event at this moment."""
        made = self.coaches["home"].substitutions_at(self.time) + self.coaches["away"].substitutions_at(self.time)
        for change in made:
            self._add_event(
                Event(
                    "substitution",
                    {"exiting_player": change["exiting_player"], "entering_player": change["entering_player"]},
                )
            )

    def _replay(self, event: Event) -> None:
        """Apply one stored event, as `_record_*` applied it when it was played, drawing nothing."""
        if event.event_type != "tip_off":
            self.period = event.period
        offset = event.occurred_at - self.starts_at
        self.wall = math.floor(offset.total_seconds())
        self._last_event_second = self.wall
        self._milliseconds = offset.microseconds // 1000
        self.events.append(event)
        event_type, roles = event.event_type, event.player_roles

        if event_type == "tip_off":
            self._record_tip_off(self._side_of(roles["winner"]))
            self.time, self.wall = 1, self.wall + 1
            return
        self.time = self.buzzer - event.clock_seconds
        if event_type == "quarter_end":
            self._close_period()
        elif event_type == "substitution":
            side = self._side_of(roles["exiting_player"])
            self.coaches[side].swap(roles["exiting_player"], roles["entering_player"], self.time)
        elif event_type == "timeout":
            self._record_timeout(event.team)
        elif event_type in {"free_throw_made", "free_throw_missed"}:
            next_state = self._record_free_throw(event_type == "free_throw_made")
            if next_state is not None:
                self.state = next_state
        else:
            next_state = self._record_play(event, state_machine.STATE_AFTER[event_type])
            if next_state is not None:
                self.state = next_state

    def _side_of(self, player_id: int) -> str:
        return "home" if player_id in self.coaches["home"].roster else "away"

    # ------------------------------------------------------------------
    # Play
    # ------------------------------------------------------------------

    def _add_event(self, event: Event) -> Event:
        """
        Place an event at this moment: on the current period's game clock, and
        in wall time a millisecond apart from others in the same second.
        """
        if self.wall != self._last_event_second:
            self._milliseconds = 0
            self._last_event_second = self.wall
        else:
            self._milliseconds += 1
        event.occurred_at = self.starts_at + timedelta(seconds=self.wall, milliseconds=self._milliseconds)
        event.period = self.period
        event.clock_seconds = self.buzzer - self.time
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
            self.wall += 1
            return

        event: Event | None = None
        if self._free_throws is not None:
            event, next_state = self._shoot_free_throw()
            if next_state is None:
                return
        elif self.shot_clock == 0:
            violation = self.generator.generate_event(
                {"type": "shot_clock_violation"}, home_list, away_list, self.possession
            )
            self.state = self._apply_event(violation, "dead_ball")
            self._stop_clock(violation)
            return
        else:
            next_state = state_machine.next_state(self.state)
            # None: the transition happens with no event, like bringing the ball up.
            drawn = state_machine.event_for(self.state, next_state)
            if drawn is not None:
                event = self.generator.generate_event(drawn, home_list, away_list, self.possession)
                next_state = self._apply_event(event, next_state)
                if next_state is None:
                    # Free throws awarded: the first is shot once play resumes.
                    self.wall += random.randint(*FREE_THROW_SECONDS)
                    return
        self.state = next_state
        if event is not None:
            # A timeout after a basket is called on it, before any stoppage
            # runs the wall clock on: an event is never placed past the wall
            # second the tick started on.
            if event.event_type in FIELD_GOALS_MADE:
                self._consider_timeout()
            self._stop_clock(event)

        time_spent = min(_time_spent_for_state(next_state, self.shot_clock), self.shot_clock)
        self.time += time_spent
        self.wall += time_spent
        self.shot_clock -= time_spent

    def _stop_clock(self, event: Event) -> None:
        """
        Run the wall clock on with the game clock stopped, for as long as play
        stops after `event`: a whistle stops it until the inbound, and so does
        a made basket in the last two minutes of the fourth quarter or of an
        overtime.
        """
        if self.state == "dead_ball":
            self.wall += random.randint(*DEAD_BALL_STOPPAGE_SECONDS)
        elif (
            event.event_type in FIELD_GOALS_MADE
            and self.period >= QUARTERS
            and self.buzzer - self.time <= LATE_GAME_SECONDS
        ):
            self.wall += random.randint(*LATE_BASKET_STOPPAGE_SECONDS)

    def _apply_event(self, event: Event, next_state: str) -> str | None:
        """
        Record an event and score it, and return the state that follows it; or
        None when it awards free throws, which are shot on the ticks that
        follow and decide that state with the last of them.
        """
        self._add_event(event)
        return self._record_play(event, next_state)

    def _record_play(self, event: Event, next_state: str) -> str | None:
        """Score a play and return the state that follows it, or None when it awards free throws."""
        event_type = event.event_type

        if event_type in MADE_SHOTS:
            self._score(MADE_SHOTS[event_type][1])
        elif event_type == "free_throw_made":
            self._score(1)

        shooter_id = event.player_roles.get("shooter")
        num_free_throws = SHOOTING_FOUL_FREE_THROWS.get(event_type, AND_ONE_FREE_THROWS.get(event_type, 0))
        if num_free_throws > 0 and shooter_id is not None:
            self._free_throws = {"foul": event_type, "shooter": shooter_id, "left": num_free_throws, "state": next_state}
            return None

        return self._next_state_after(event_type, None, next_state)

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

    def _shoot_free_throw(self) -> tuple[Event, str | None]:
        """
        Shoot the next free throw awarded, recording and scoring it. Returns it
        and, after the last one, the state that follows by whether it went in;
        None while more are to come, the wall clock run on to the next.
        """
        made = random.random() < FREE_THROW_PCT
        event = self._add_event(
            Event("free_throw_made" if made else "free_throw_missed", {"shooter": self._free_throws["shooter"]})
        )
        next_state = self._record_free_throw(made)
        if next_state is None:
            self.wall += random.randint(*FREE_THROW_SECONDS)
        return event, next_state

    def _record_free_throw(self, made: bool) -> str | None:
        """Score a free throw; after the last one awarded, return the state that follows."""
        free_throws = self._free_throws
        if made:
            self._score(1)
        free_throws["left"] -= 1
        if free_throws["left"]:
            return None
        self._free_throws = None
        return self._next_state_after(free_throws["foul"], made, free_throws["state"])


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
