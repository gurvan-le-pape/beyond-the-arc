"""The fouls of one team, as the scorer's table counts them: who may not play any more, and
when the team's fouls give free throws."""

from collections import Counter
from collections.abc import Mapping, Sequence

from engine.match import notes
from engine.match.coach import Player
from engine.match.rules import (
    PLAYER_FOULS_ALLOWED,
    SERIOUS_FOULS_ALLOWED,
    TEAM_FOULS_ALLOWED,
)
from engine.shared.plays import SERIOUS_FOULS


class Fouls:
    def __init__(self) -> None:
        # Of the period. An overtime goes on with the fourth period's.
        self._team = 0
        self._players: Counter[Player] = Counter()
        self._serious: Counter[Player] = Counter()

    @classmethod
    def resume(
        cls, team: Sequence[Player], statistics: Mapping[Player, Mapping[str, int]], kept: dict
    ) -> Fouls:
        """A player's fouls are public, among the statistics."""
        notes.check(kept, {"team": notes.whole(0), "serious": notes.anything})
        fouls = cls()
        fouls._team = kept["team"]
        fouls._players.update({p: statistics[p]["fouls"] for p in team if p in statistics})
        # Named once for each of them.
        named = notes.players(kept["serious"], team, repeated=True)
        fouls._serious.update(named)
        return fouls

    def notes(self) -> dict:
        return {
            "team": self._team,
            "serious": sorted(player.id for player in self._serious.elements()),
        }

    def add(self, kind: str, player: Player) -> None:
        self._team += 1
        self._players[player] += 1
        self._serious[player] += kind in SERIOUS_FOULS

    def start_period(self) -> None:
        self._team = 0

    @property
    def give_free_throws(self) -> bool:
        return self._team > TEAM_FOULS_ALLOWED

    def is_last(self, kind: str, player: Player) -> bool:
        """Whether one more, of this kind, ends the match of this player."""
        return (
            self._players[player] == PLAYER_FOULS_ALLOWED
            or kind in SERIOUS_FOULS
            and self._serious[player] == SERIOUS_FOULS_ALLOWED
        )

    def is_out(self, player: Player) -> bool:
        return (
            self._players[player] > PLAYER_FOULS_ALLOWED
            or self._serious[player] > SERIOUS_FOULS_ALLOWED
        )
