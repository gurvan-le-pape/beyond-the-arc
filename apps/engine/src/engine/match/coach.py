"""The coach of one team: who starts, who goes off and who comes on.

Nothing about a player's minutes is decided before the match reaches it. The coach only knows
when the next look at the bench is due, and then chooses from the minutes played so far. Once it
is due, it waits until the game lets players change.
"""

from collections.abc import Sequence
from random import Random
from typing import NamedTuple

from engine.match.rules import ON_COURT, REGULATION_SECONDS
from engine.shared.settings import (
    BETWEEN_SUBSTITUTIONS,
    SUBSTITUTIONS_AT_ONCE,
    TARGET_MINUTES,
)


class Player(NamedTuple):
    id: int
    position: str
    level: float


class Substitution(NamedTuple):
    off: Player
    on: Player


class Coach:
    def __init__(self, team: Sequence[Player], chance: Random) -> None:
        self._chance = chance
        ranked = _starters_first(team)
        # A player who comes on takes the place of the one who goes off, in both lists.
        self.on_court = ranked[:ON_COURT]
        self._bench = ranked[ON_COURT:]
        self._target = _target_seconds(ranked)
        self._played = dict.fromkeys(ranked, 0)
        self._on_since = dict.fromkeys(self.on_court, 0)
        self._look_at_bench_after(0)

    def substitutions(self, now: int) -> list[Substitution]:
        """Those to make now, already made, if a look at the bench is due. Asked only when the
        rules allow a change, at this second of the game clock. None in overtime, which the
        players on court at the end of the fourth period play."""
        if not self._next_look <= now < REGULATION_SECONDS:
            return []
        made = []
        for _ in range(self._chance.randint(*SUBSTITUTIONS_AT_ONCE)):
            change = self._best_change(now)
            if change is None:
                break
            self._make(change, now)
            made.append(change)
        # Counted from when it was due: waiting for the ball to be dead does not slow the coach.
        self._look_at_bench_after(self._next_look)
        return made

    def _look_at_bench_after(self, last: int) -> None:
        self._next_look = REGULATION_SECONDS
        if self._bench:
            self._next_look = last + self._chance.randint(*BETWEEN_SUBSTITUTIONS)

    def _best_change(self, now: int) -> Substitution | None:
        """The player furthest ahead of their target for the one furthest behind, if one is."""
        ahead = {
            player: self._seconds(player, now) - target * now / REGULATION_SECONDS
            for player, target in self._target.items()
        }
        off = max(self.on_court, key=ahead.__getitem__)
        on = min(self._bench, key=ahead.__getitem__)
        if ahead[on] >= 0 or ahead[off] <= ahead[on]:
            return None
        return Substitution(off, on)

    def _seconds(self, player: Player, now: int) -> int:
        return self._played[player] + now - self._on_since.get(player, now)

    def _make(self, change: Substitution, now: int) -> None:
        off, on = change
        self._played[off] = self._seconds(off, now)
        del self._on_since[off]
        self._on_since[on] = now
        self.on_court[self.on_court.index(off)] = on
        self._bench[self._bench.index(on)] = off


def _starters_first(team: Sequence[Player]) -> list[Player]:
    """The best at each position, then the best of the others, whatever they play."""
    best = sorted(team, key=lambda player: player.level, reverse=True)
    at_each_position = {}
    for player in best:
        at_each_position.setdefault(player.position, player)
    starters = list(at_each_position.values())
    return starters + [player for player in best if player not in starters]


def _target_seconds(ranked: Sequence[Player]) -> dict[Player, float]:
    minutes = TARGET_MINUTES[: len(ranked)]
    scale = ON_COURT * REGULATION_SECONDS / (sum(minutes) * 60)
    return {player: of * 60 * scale for player, of in zip(ranked, minutes, strict=True)}
