"""The result of a match that is over, counted again from its plays alone.

What was added up while it was played is only compared with that count. A play lost or doubled,
or a point or a figure changed, shows in one and not in the other, and the match then has no
result to write.
"""

from collections.abc import Mapping, Sequence

from engine.match import notes
from engine.match.box_score import FIGURES, BoxScore
from engine.match.coach import Player, starters
from engine.match.court import Place
from engine.match.game import Play
from engine.match.rules import OPPONENT, PERIODS, Side, seconds_through
from engine.match.storage import Result, Saved, StoredPlay, Teams
from engine.shared.plays import MADE_SHOTS, points


def count_again(saved: Saved, teams: Teams, plays: Sequence[StoredPlay]) -> Result:
    """Refuses plays that cannot be those of a whole match, or that `saved` does not agree with."""
    try:
        return _count_again(saved, teams, plays)
    except notes.Damaged as error:
        raise notes.Damaged(f"Match {saved.match_id} cannot end: {error}.") from error


def _count_again(saved: Saved, teams: Teams, plays: Sequence[StoredPlay]) -> Result:
    notes.refuse_unless(len(plays) == saved.engine_notes["plays"], "another number of plays")
    periods, box_score = _count(teams, plays)
    notes.refuse_unless(
        periods == {"home": saved.home_periods, "away": saved.away_periods},
        "another score than its plays make",
    )
    statistics = {
        player.id: [figures[name] for name in FIGURES] for player, figures in box_score.of.items()
    }
    size = len(FIGURES)
    added_up = {
        player: saved.statistics[i * size : (i + 1) * size]
        for i, player in enumerate(saved.player_ids)
    }
    notes.refuse_unless(statistics == added_up, "other statistics than its plays make")
    return Result(saved.match_id, periods["home"], periods["away"], plays, statistics)


def _count(teams: Teams, plays: Sequence[StoredPlay]) -> tuple[dict[Side, list[int]], BoxScore]:
    """The points of each period, and what each player has done."""
    everyone = {player.id: player for team in teams.values() for player in team}
    box_score = BoxScore({side: starters(team) for side, team in teams.items()})
    periods: dict[Side, list[int]] = {"home": [], "away": []}
    clock = 0
    between_periods, over = True, False
    for stored in plays:
        notes.refuse_unless(not over, "a play after its end")
        play = _play(stored, everyone)
        if between_periods:
            for of_side in periods.values():
                of_side.append(0)
            period = len(periods["home"])
            clock = seconds_through(period) - seconds_through(period - 1)
        notes.refuse_unless(
            play.period == period and 0 <= play.clock_seconds <= clock, "plays out of order"
        )
        clock = play.clock_seconds
        _check_who(play, teams, box_score)
        if scored := points(play.kind):
            periods[play.side][-1] += scored
        home, away = (sum(of_side) for of_side in periods.values())
        notes.refuse_unless((play.home_score, play.away_score) == (home, away), "a score out of order")
        box_score.add(play)
        between_periods = play.kind == "quarter_end"
        if between_periods:
            notes.refuse_unless(clock == 0, "a period cut short")
            over = period >= PERIODS and home != away
    notes.refuse_unless(over, "it is not over")
    return periods, box_score


def _play(stored: StoredPlay, everyone: Mapping[int, Player]) -> Play:
    """With its players, who must be of one of the two teams."""
    named = (stored.player_id, stored.other_player_id)
    notes.refuse_unless(all(id_ is None or id_ in everyone for id_ in named), f"players {named}")
    player, other = map(everyone.get, named)
    place = None if stored.x_cm is None else Place(stored.x_cm, stored.y_cm)
    return Play(
        stored.kind, stored.side, player, other, place, stored.period, stored.clock_seconds,
        stored.home_score, stored.away_score,
        # When it happened adds nothing to a count.
        after_ms=0,
    )


def _check_who(play: Play, teams: Teams, box_score: BoxScore) -> None:
    """Those it names are on court, each for the right side."""
    notes.refuse_unless(play.side or not (play.player or points(play.kind)), "a play of no side")
    if play.player:
        on_court = box_score.on_court
        notes.refuse_unless(play.player in on_court[play.side], f"{play.player.id} not on court")
        if play.kind == "substitution":
            may_be = [None, *(p for p in teams[play.side] if p not in on_court[play.side])]
        else:
            # Who passed is a teammate. Who blocked, fouled, was fouled or lost the ball is not.
            side = play.side if play.kind in MADE_SHOTS else OPPONENT[play.side]
            may_be = [None, *(p for p in on_court[side] if p != play.player)]
        notes.refuse_unless(play.other in may_be, f"{play.other and play.other.id} out of place")
