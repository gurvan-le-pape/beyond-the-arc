"""What each player has done in a match, counted from its plays alone, in their order."""

from collections import Counter
from collections.abc import Mapping, Sequence

from engine.match.coach import Player
from engine.match.court import zone_of
from engine.match.game import Play
from engine.match.rules import OPPONENT, Side, seconds_through
from engine.shared.plays import (
    AND_ONES,
    BALL_LOST,
    DEFENSIVE_FOULS,
    FOULS_ON_A_SHOT,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    SERIOUS_FOULS,
    THREE,
    points,
)

# In the order the database keeps them, which docs/live-statistics.json gives to every reader.
FIGURES = (
    "seconds",
    "twos_made", "twos_taken",
    "threes_made", "threes_taken",
    "free_throws_made", "free_throws_taken",
    "rebounds_offensive", "rebounds_defensive",
    "assists", "steals", "blocks", "turnovers", "fouls",
    "plus_minus",
)


def _shot(zone: str) -> str:
    return "threes" if zone == THREE else "twos"


# What a play adds to the player it names first, then to the other.
_FOR_THE_PLAYER = {
    **{
        kind: (f"{_shot(zone)}_made", f"{_shot(zone)}_taken")
        for kind, zone in (MADE_SHOTS | AND_ONES).items()
    },
    **{kind: (f"{_shot(zone)}_taken",) for kind, zone in MISSED_SHOTS.items()},
    "free_throw_made": ("free_throws_made", "free_throws_taken"),
    "free_throw_missed": ("free_throws_taken",),
    "offensive_rebound": ("rebounds_offensive",),
    "defensive_rebound": ("rebounds_defensive",),
    "steal": ("steals",),
    **dict.fromkeys(BALL_LOST, ("turnovers",)),
    **dict.fromkeys(OFFENSIVE_FOULS, ("fouls", "turnovers")),
    **dict.fromkeys(DEFENSIVE_FOULS | SERIOUS_FOULS, ("fouls",)),
}
_FOR_THE_OTHER = {
    **dict.fromkeys(MADE_SHOTS, "assists"),
    "blocked_shot": "blocks",
    "steal": "turnovers",
    **dict.fromkeys(FOULS_ON_A_SHOT, "fouls"),
}


class BoxScore:
    def __init__(self, on_court: Mapping[Side, Sequence[Player]]) -> None:
        self.on_court = {side: list(players) for side, players in on_court.items()}
        # Everyone who has come on, in that order.
        self.of: dict[Player, Counter[str]] = {
            player: Counter() for players in on_court.values() for player in players
        }
        # Of the game clock.
        self._seconds = 0

    @classmethod
    def resume(
        cls,
        on_court: Mapping[Side, Sequence[Player]],
        of: Mapping[Player, Mapping[str, int]],
        seconds: int,
    ) -> BoxScore:
        """As it was after this many seconds of the game clock."""
        box_score = cls(on_court)
        box_score.of = {player: Counter(figures) for player, figures in of.items()}
        box_score._seconds = seconds
        return box_score

    def add(self, play: Play) -> None:
        self.run_to(seconds_through(play.period) - play.clock_seconds)
        if play.kind == "substitution":
            self._change(play)
            return
        if play.player:
            self.of[play.player].update(_for_the_player(play))
        if play.other and play.kind in _FOR_THE_OTHER:
            self.of[play.other][_FOR_THE_OTHER[play.kind]] += 1
        if scored := points(play.kind):
            for player in self.on_court[play.side]:
                self.of[player]["plus_minus"] += scored
            for player in self.on_court[OPPONENT[play.side]]:
                self.of[player]["plus_minus"] -= scored

    def run_to(self, seconds: int) -> None:
        """Those on court have played until then."""
        for players in self.on_court.values():
            for player in players:
                self.of[player]["seconds"] += seconds - self._seconds
        self._seconds = seconds

    def _change(self, play: Play) -> None:
        side = self.on_court[play.side]
        if play.other:
            side[side.index(play.player)] = play.other
            self.of.setdefault(play.other, Counter())
        else:
            side.remove(play.player)


def _for_the_player(play: Play) -> Sequence[str]:
    if play.kind == "blocked_shot":
        return (f"{_shot(zone_of(play.place))}_taken",)
    return _FOR_THE_PLAYER.get(play.kind, ())
