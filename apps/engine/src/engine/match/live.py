"""One match being played: its play, what its players have done, and when its seconds began."""

import math
from collections.abc import Mapping
from datetime import datetime, timedelta
from random import Random

from engine.match import notes
from engine.match.box_score import FIGURES, BoxScore
from engine.match.game import Game, Play
from engine.match.storage import Saved, Teams

# A match this late is played from now on, and not from its time: nobody has seen those minutes.
LATE_SECONDS = 60


class Live:
    def __init__(
        self,
        match_id: int,
        teams: Teams,
        game: Game,
        box_score: BoxScore,
        began_at: datetime,
        plays: int = 0,
    ) -> None:
        self.match_id = match_id
        self.teams = teams
        self.began_at = began_at
        # How many are written: they are numbered from 1.
        self.plays = plays
        self._game = game
        self._box_score = box_score

    @classmethod
    def start(cls, match_id: int, teams: Teams, starts_at: datetime, chance: Random) -> Live:
        game = Game(teams["home"], teams["away"], chance)
        on_court = {side: coach.on_court for side, coach in game.coaches.items()}
        return cls(match_id, teams, game, BoxScore(on_court), starts_at)

    @classmethod
    def resume(cls, saved: Saved, teams: Teams, now: datetime, chance: Random) -> Live:
        """Goes on from the last second saved: the time without an engine is a stoppage, and
        nothing is played of it. Refuses a saved point that cannot be one."""
        try:
            return cls._resume(saved, teams, now, chance)
        except notes.Damaged as error:
            raise type(error)(f"Match {saved.match_id} cannot go on: {error}.") from error

    @classmethod
    def _resume(cls, saved: Saved, teams: Teams, now: datetime, chance: Random) -> Live:
        version = saved.engine_notes_version
        if version != notes.VERSION:
            raise notes.OtherVersion(f"notes of version {version}")
        notes.check(saved.engine_notes, {"plays": notes.whole(1), "game": notes.anything})
        everyone = [*teams["home"], *teams["away"]]
        size = len(FIGURES)
        notes.refuse_unless(
            len(saved.statistics) == size * len(saved.player_ids), "players without their figures"
        )
        statistics = {
            player: dict(zip(FIGURES, saved.statistics[first : first + size], strict=True))
            for player, first in zip(
                notes.players(saved.player_ids, everyone),
                range(0, len(saved.statistics), size),
                strict=True,
            )
        }
        playing = notes.players(saved.on_court, everyone)
        on_court = {side: [player for player in playing if player in teams[side]] for side in teams}
        periods = {"home": saved.home_periods, "away": saved.away_periods}
        game = Game.resume(teams, periods, on_court, statistics, saved.engine_notes["game"], chance)
        notes.refuse_unless(game.clock_seconds == saved.clock_seconds, "another clock")
        for side, team in teams.items():
            scored = sum(_points(statistics[player]) for player in team if player in statistics)
            notes.refuse_unless(scored == game.score[side], "a score its players did not make")
        began_at = now - timedelta(seconds=game.until)
        box_score = BoxScore.resume(on_court, statistics, game.played)
        return cls(saved.match_id, teams, game, box_score, began_at, saved.engine_notes["plays"])

    @property
    def over(self) -> bool:
        return self._game.over

    def advance(self, now: datetime) -> list[Play]:
        """Plays until now, and returns the new plays. Each is dated `after_ms` after `began_at`."""
        until = math.floor((now - self.began_at).total_seconds())
        if until - self._game.until > LATE_SECONDS:
            # Its next second is the one that has just gone.
            until = self._game.until + 1
            self.began_at = now - timedelta(seconds=until)
        return self.play_to(max(until, self._game.until))

    def play_to_the_end(self) -> list[Play]:
        """The whole match at once, for one that is of the past."""
        return self.play_to(math.inf)

    def play_to(self, until: float) -> list[Play]:
        """This many seconds after its start."""
        new = self._game.advance(until)
        for play in new:
            self._box_score.add(play)
        self._box_score.run_to(self._game.played)
        self.plays += len(new)
        return new

    def saved(self) -> Saved:
        """All that is kept of the match at this second, its plays aside."""
        of = self._box_score.of
        on_court = [p.id for coach in self._game.coaches.values() for p in coach.on_court]
        return Saved(
            self.match_id,
            self._game.clock_seconds,
            list(self._game.periods["home"]),
            list(self._game.periods["away"]),
            on_court,
            [player.id for player in of],
            [figures[name] for figures in of.values() for name in FIGURES],
            notes.VERSION,
            {"plays": self.plays, "game": self._game.notes()},
        )


def _points(figures: Mapping[str, int]) -> int:
    return 2 * figures["twos_made"] + 3 * figures["threes_made"] + figures["free_throws_made"]
