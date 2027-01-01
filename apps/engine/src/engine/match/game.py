"""One match, played forward on request. It knows nothing of the database, nor of what comes
after the last second it was asked for.

An attack goes through four states, and each step draws the next one and the play that leads
to it:

1. `possession`, the ball is brought up: a shot, or a whistle;
2. `shot_attempt`: a basket, a miss or a block to rebound, or a foul;
3. `rebound`: the ball to one side or the other, which shoots at once if its time is short;
4. `dead_ball`, until the inbound.

A foul may send its player off and give free throws, which are steps of their own. So are the
start of a period and a shot clock that runs out. The coaches change players only where the rules
let them: before a period's first second, during a timeout, and while the ball is dead until an
inbound.
"""

from collections.abc import Sequence
from random import Random
from typing import NamedTuple

from engine.match.coach import Coach, Player
from engine.match.court import Place
from engine.match.draws import Involved, involved, next_step, pick
from engine.match.fouls import Fouls
from engine.match.rules import (
    BREAK_SECONDS,
    HALF_TIME_SECONDS,
    LATE_SECONDS,
    ON_COURT_AT_LEAST,
    OPPONENT,
    OVERTIME_SECONDS,
    PERIOD_SECONDS,
    PERIODS,
    REGULATION_SECONDS,
    SHOT_CLOCK,
    SHOT_CLOCK_KEPT_BALL,
    TIMEOUT_SECONDS,
    TIMEOUTS_AT_THE_END,
    TIMEOUTS_FROM_PERIOD,
    TIMEOUTS_IN_OVERTIME,
    Side,
)
from engine.shared.plays import (
    BALL_LOST,
    DEFENSIVE_FOULS,
    FOULS,
    FOULS_ON_A_SHOT,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    SERIOUS_FOULS,
    TECHNICAL,
    UNSPORTSMANLIKE,
    free_throws,
    points,
)
from engine.shared.settings import (
    ATTACK_SECONDS,
    FREE_THROW_SECONDS,
    FREE_THROWS_MADE,
    HURRIED_SHOT_COST,
    HURRIED_SHOT_SECONDS,
    HURRY_SECONDS,
    KEPT_FOR_THE_SHOT,
    LATE_BASKET_SECONDS,
    REBOUND_SECONDS,
    SHOT_SECONDS,
    TIMEOUT_RUN,
    TIMEOUTS_CALLED,
    WHISTLE_SECONDS,
)

# After these the other side has the ball.
_BALL_TO_THE_OTHER = {*MADE_SHOTS, *BALL_LOST, *OFFENSIVE_FOULS, "steal", "defensive_rebound"}

# Before the play of these states, both coaches may change players.
_SUBSTITUTIONS_IN = {"period_start", "dead_ball"}


class Play(NamedTuple):
    """`side` is the player's, or the one that calls a timeout."""

    kind: str
    side: Side | None
    player: Player | None
    other: Player | None
    place: Place | None
    period: int
    # What is left of the period.
    clock_seconds: int
    # After the play.
    home_score: int
    away_score: int
    # Since the start of the match, by everybody's clock, which never stops.
    after_ms: int


class FreeThrows(NamedTuple):
    """Those left to take."""

    shooter: Player
    side: Side
    left: int
    # The ball goes back to the side that had it, whatever the last one does.
    ball_kept: bool


class Game:
    """Two clocks run: the game's stops at each whistle, and everybody's goes on."""

    def __init__(self, home: Sequence[Player], away: Sequence[Player], chance: Random) -> None:
        self._chance = chance
        self.coaches = {"home": Coach(home, chance), "away": Coach(away, chance)}
        # The points of each period so far, the one being played included.
        self.periods: dict[Side, list[int]] = {"home": [], "away": []}
        self.over = False
        self._state = "period_start"
        self._attacker: Side | None = None
        self._tip_off_winner: Side | None = None
        self._shot_clock = SHOT_CLOCK
        self._off_the_rim = False
        self._hurried = False
        # Seconds played, overtimes included, and seconds since the start.
        self._played = 0
        self._elapsed = 0
        self._last_play_ms = -1
        self._at_the_line: FreeThrows | None = None
        self._fouls = {"home": Fouls(), "away": Fouls()}
        self._timeouts: dict[Side, int] = {"home": 0, "away": 0}
        # The points of each side since the other scored, or called a timeout.
        self._run: dict[Side, int] = {"home": 0, "away": 0}
        self._new_plays: list[Play] = []

    @property
    def period(self) -> int:
        """From 1, and 0 before the tip-off."""
        return len(self.periods["home"])

    @property
    def score(self) -> dict[Side, int]:
        return {side: sum(periods) for side, periods in self.periods.items()}

    def advance(self, until: float) -> list[Play]:
        """Plays every second that is over, this long after the start, and returns the new plays:
        none is dated later than that.

        In one go or in many, the same draws are made in the same order.
        """
        self._new_plays = []
        if not self.period and until >= 1:
            self._tip_off()
        while not self.over:
            # The last step of a period runs past its end, on both clocks.
            too_far = max(0, self._played - self._period_end)
            if self._elapsed - too_far + 1 > until:
                break
            if self._played >= self._period_end:
                self._end_period(too_far)
            else:
                if self._state in _SUBSTITUTIONS_IN:
                    self._substitute()
                self._step()
        return self._new_plays

    @property
    def _period_end(self) -> int:
        overtimes = max(0, self.period - PERIODS)
        return min(self.period, PERIODS) * PERIOD_SECONDS + overtimes * OVERTIME_SECONDS

    @property
    def _late(self) -> bool:
        return self.period >= PERIODS and self._period_end - self._played <= LATE_SECONDS

    # Periods

    def _tip_off(self) -> None:
        winner = self._chance.choice(("home", "away"))
        self._tip_off_winner = winner
        self._open_period()
        jumper = pick(self.coaches[winner].on_court, "rebound", self._chance)
        self._record("tip_off", winner, Involved(jumper))

    def _open_period(self) -> None:
        """The side that lost the tip-off has the first ball of the even periods, overtimes
        included, and the other that of the odd ones."""
        for periods in self.periods.values():
            periods.append(0)
        odd = self.period % 2 == 1
        self._attacker = self._tip_off_winner if odd else OPPONENT[self._tip_off_winner]
        self._shot_clock = SHOT_CLOCK
        self._hurried = False
        self._state = "period_start"
        if self.period <= PERIODS:
            for fouls in self._fouls.values():
                fouls.start_period()
        given = TIMEOUTS_FROM_PERIOD.get(self.period)
        if self.period > PERIODS:
            given = TIMEOUTS_IN_OVERTIME
        if given is not None:
            self._timeouts = {"home": given, "away": given}

    def _end_period(self, too_far: int) -> None:
        self._played -= too_far
        self._elapsed -= too_far
        self._record("quarter_end")
        score = self.score
        if self._played >= REGULATION_SECONDS and score["home"] != score["away"]:
            self.over = True
            return
        self._elapsed += HALF_TIME_SECONDS if self.period == PERIODS // 2 else BREAK_SECONDS
        self._open_period()

    # Play

    def _step(self) -> None:
        if self._state == "period_start":
            # The first attack starts a second after its period.
            self._run_clocks(1)
            self._state = "possession"
        elif self._at_the_line:
            self._take_free_throw()
        elif not self._shot_clock:
            self._play("shot_clock_violation", "dead_ball")
        else:
            cost = HURRIED_SHOT_COST if self._hurried else 0
            self._hurried = False
            following, kind = next_step(self._state, *self._sides(), self._chance, cost)
            while kind in FOULS and not self._foulers(kind):
                following, kind = next_step(self._state, *self._sides(), self._chance, cost)
            if kind:
                self._play(kind, following)
            else:
                self._enter(following)

    def _play(self, kind: str, following: str) -> None:
        attackers, defenders = self._sides()
        who = involved(kind, attackers, defenders, self._foulers(kind), self._chance)
        side = self._attacker if who.player in attackers else OPPONENT[self._attacker]
        self._record(kind, side, who)
        self._set_shot_clock(kind, side)
        if kind in FOULS:
            self._punish(kind, side, who)
            if self._at_the_line:
                self._wait(FREE_THROW_SECONDS)
                return
        if kind in _BALL_TO_THE_OTHER:
            self._attacker = OPPONENT[self._attacker]
        if kind in MADE_SHOTS:
            self._consider_timeout()
            if self._late:
                self._wait(LATE_BASKET_SECONDS)
        if kind == "offensive_rebound" and self._shot_clock <= HURRY_SECONDS:
            self._hurried = True
            following = "shot_attempt"
        self._enter(following)

    def _sides(self) -> tuple[list[Player], list[Player]]:
        """Those on court, the attackers first."""
        return (
            self.coaches[self._attacker].on_court,
            self.coaches[OPPONENT[self._attacker]].on_court,
        )

    def _foulers(self, kind: str) -> list[Player]:
        """Those on court who may commit this foul, if it is one: nobody whose last it would be
        when their side has only two players left."""
        if kind not in FOULS:
            return []
        sides = [OPPONENT[self._attacker]]
        if kind in OFFENSIVE_FOULS:
            sides = [self._attacker]
        elif kind == TECHNICAL:
            sides = [self._attacker, *sides]
        return [
            player
            for side in sides
            for player in self.coaches[side].on_court
            if self.coaches[side].players_left > ON_COURT_AT_LEAST
            or not self._fouls[side].is_last(kind, player)
        ]

    def _punish(self, kind: str, side: Side, who: Involved) -> None:
        """Counts the foul, sends its player off if it is the last, then gives the free throws.
        `side` is that of the first player named."""
        on_a_shot = kind in FOULS_ON_A_SHOT
        fouler, fouled = (who.other, who.player) if on_a_shot else (who.player, who.other)
        by = OPPONENT[side] if on_a_shot else side
        fouls = self._fouls[by]
        last = fouls.is_last(kind, fouler)
        fouls.add(kind, fouler)
        if last:
            off, on = self.coaches[by].send_off(fouler, self._played)
            self._record("substitution", by, Involved(off, on))
        if given := free_throws(kind, in_the_bonus=fouls.give_free_throws):
            # Nobody in particular is fouled by a technical foul: the best of the others shoots.
            shooter = fouled or max(
                self.coaches[OPPONENT[by]].on_court, key=lambda player: player.level
            )
            self._at_the_line = FreeThrows(
                shooter, OPPONENT[by], given, ball_kept=kind in SERIOUS_FOULS
            )

    def _take_free_throw(self) -> None:
        shooter, side, left, ball_kept = self._at_the_line
        made = self._chance.random() < FREE_THROWS_MADE
        kind = "free_throw_made" if made else "free_throw_missed"
        self._record(kind, side, Involved(shooter))
        if left > 1:
            self._at_the_line = self._at_the_line._replace(left=left - 1)
            self._wait(FREE_THROW_SECONDS)
            return
        self._at_the_line = None
        if ball_kept:
            self._enter("dead_ball")
        elif made:
            self._attacker = OPPONENT[self._attacker]
            self._shot_clock = SHOT_CLOCK
            self._enter("dead_ball")
        else:
            self._let_rebound(off_the_rim=True)
            self._enter("rebound")

    def _enter(self, state: str) -> None:
        """Runs the clocks for as long as the state lasts before its own play."""
        self._state = state
        if state == "dead_ball":
            self._wait(WHISTLE_SECONDS)
            return
        if state == "rebound":
            seconds = min(self._chance.randint(*REBOUND_SECONDS), self._shot_clock)
        else:
            lasts, kept = {
                "possession": (ATTACK_SECONDS, KEPT_FOR_THE_SHOT),
                # A second before the clock ends, when there is one: nobody waits for it.
                "shot_attempt": (HURRIED_SHOT_SECONDS if self._hurried else SHOT_SECONDS, 1),
            }[state]
            last = max(0 if self._hurried else 1, self._shot_clock - kept)
            seconds = self._chance.randint(*(min(limit, last) for limit in lasts))
        self._shot_clock -= seconds
        self._run_clocks(seconds)

    def _set_shot_clock(self, kind: str, side: Side) -> None:
        """What the next attack has. An inbound changes nothing: what stopped the play did."""
        if kind in _BALL_TO_THE_OTHER:
            self._shot_clock = SHOT_CLOCK
        elif kind in MISSED_SHOTS or kind == "blocked_shot":
            self._let_rebound(off_the_rim=kind in MISSED_SHOTS)
        elif kind == "offensive_rebound" and self._off_the_rim:
            self._shot_clock = SHOT_CLOCK_KEPT_BALL
        elif kind == UNSPORTSMANLIKE:
            self._shot_clock = SHOT_CLOCK_KEPT_BALL
        elif kind in DEFENSIVE_FOULS or kind == TECHNICAL and side != self._attacker:
            self._shot_clock = max(SHOT_CLOCK_KEPT_BALL, self._shot_clock)

    def _let_rebound(self, *, off_the_rim: bool) -> None:
        """A ball that has touched the rim gives time for another shot. One that was blocked
        never has, here: its clock runs on, and who recovers it keeps what is left."""
        self._off_the_rim = off_the_rim
        if off_the_rim:
            self._shot_clock = SHOT_CLOCK

    def _consider_timeout(self) -> None:
        """The side that has just conceded a basket may stop the other's run, and both coaches may
        then change players."""
        caller, scorer = self._attacker, OPPONENT[self._attacker]
        if self._late:
            self._timeouts[caller] = min(self._timeouts[caller], TIMEOUTS_AT_THE_END)
        if self._run[scorer] < TIMEOUT_RUN or not self._timeouts[caller]:
            return
        if self._chance.random() < TIMEOUTS_CALLED:
            self._record("timeout", caller)
            self._timeouts[caller] -= 1
            self._run[scorer] = 0
            self._substitute()
            self._elapsed += TIMEOUT_SECONDS

    def _substitute(self) -> None:
        for side, coach in self.coaches.items():
            for off, on in coach.substitutions(self._played):
                self._record("substitution", side, Involved(off, on))

    def _run_clocks(self, seconds: int) -> None:
        self._played += seconds
        self._elapsed += seconds

    def _wait(self, seconds: tuple[int, int]) -> None:
        """The game's clock stands still, between the shortest and the longest given."""
        self._elapsed += self._chance.randint(*seconds)

    def _record(self, kind: str, side: Side | None = None, who: Involved | None = None) -> None:
        if scored := points(kind):
            self.periods[side][-1] += scored
            self._run[side] += scored
            self._run[OPPONENT[side]] = 0
        # Two plays of the same second are a millisecond apart.
        after_ms = max(self._elapsed * 1000, self._last_play_ms + 1)
        self._last_play_ms = after_ms
        player, other, place = who or (None, None, None)
        self._new_plays.append(
            Play(
                kind, side, player, other, place,
                self.period, self._period_end - self._played,
                self.score["home"], self.score["away"],
                after_ms,
            )
        )
