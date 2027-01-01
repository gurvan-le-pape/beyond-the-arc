"""One match played as time passes, without a database."""

import json
import math
from collections import Counter
from datetime import timedelta
from pathlib import Path
from random import Random

import pytest
from tests.sample import figures, matches
from tests.saved_matches import STARTS_AT, at, teams

from engine.match.box_score import FIGURES, BoxScore
from engine.match.coach import Coach
from engine.match.live import Live
from engine.match.storage import Saved

OTHER = {"home": "away", "away": "home"}
# The names of tests/sample.py, which counts the shots by zone.
BY_ZONE = {
    "twos_made": ("two_points_int_made", "two_points_ext_made"),
    "twos_taken": ("two_points_int_attempted", "two_points_ext_attempted"),
    "threes_made": ("three_points_made",),
    "threes_taken": ("three_points_attempted",),
    "free_throws_taken": ("free_throws_attempted",),
}


def length(period):
    return 600 if period <= 4 else 300


def stored(match):
    """As the database gives it back."""
    return Saved(*json.loads(json.dumps(match.saved())))


def whole(live):
    """The last second of its plays."""
    second = 0
    while not live.over:
        second += 5
        live.advance(at(second))
    return second


def test_a_match_stopped_at_any_second_goes_on_exactly_as_if_it_had_not():
    for seed in range(60):
        chance = Random(seed)
        of = teams(seed * 100, chance.randint(8, 12))
        end = whole(Live.start(seed, of, STARTS_AT, Random(seed)))
        stop = chance.randint(1, end)

        draws = Random(seed)
        never_stopped = Live.start(seed, of, STARTS_AT, draws)
        never_stopped.advance(at(1))
        for second in range(6, stop, 5):
            never_stopped.advance(at(second))
        never_stopped.advance(at(stop))
        saved, drawn = stored(never_stopped), draws.getstate()
        # A day later.
        new_draws = Random()
        resumed = Live.resume(saved, of, at(stop + 86_400), new_draws)
        new_draws.setstate(drawn)

        assert stored(resumed) == saved
        for second in range(stop, end + 5, 5):
            assert resumed.advance(at(second + 86_400)) == never_stopped.advance(at(second))
            assert stored(resumed) == stored(never_stopped)
        assert resumed.over


def everything(live):
    """All that a match is made of, whatever it is named, but for chance. A coach's seconds are
    counted from another moment once resumed: only what they come to is compared."""
    game = live._game
    of_game = {name: value for name, value in vars(game).items() if name not in ("_chance", "_new_plays")}
    of_coaches = {
        side: (coach.on_court, coach._bench, coach._next_look, coach._ahead(game._played))
        for side, coach in game.coaches.items()
    }
    of_fouls = {side: vars(fouls) for side, fouls in game._fouls.items()}
    return of_game | {"coaches": of_coaches, "_fouls": of_fouls}, vars(live._box_score), live.plays


# States that seldom come, and change little of what follows: a match that forgot one would
# often end the same.
RARE = {
    "a serious foul given": lambda game: any(fouls._serious.total() for fouls in game._fouls.values()),
    "free throws after which the ball is kept": lambda game: game._at_the_line and game._at_the_line.ball_kept,
    "a rebound after the rim": lambda game: game._state == "rebound" and game._off_the_rim,
    "a hurried shot": lambda game: game._hurried,
    "an empty bench": lambda game: any(not coach._bench for coach in game.coaches.values()),
}


def test_nothing_of_a_match_is_forgotten_at_any_turn():
    seen = Counter()
    for seed in range(40):
        of = teams(seed * 100, 8)
        live = Live.start(seed, of, STARTS_AT, Random(seed))
        second = 0
        while not live.over:
            second += 5
            live.advance(at(second))
            resumed = Live.resume(live.saved(), of, at(second), Random(0))
            assert everything(resumed) == everything(live)
            seen.update(what for what, true in RARE.items() if true(live._game))
    assert set(seen) == set(RARE)


def test_every_figure_is_what_the_plays_say():
    for played in matches(100, Random(5)):
        on_court = {
            "home": Coach(played.home, Random(0)).on_court,
            "away": Coach(played.away, Random(0)).on_court,
        }
        box_score = BoxScore(on_court)
        # Worked out again: who is on court after each play, for how long, and for which baskets.
        expected, now = figures(played.plays), 0
        seconds, plus_minus = Counter(), Counter()
        playing = {side: set(players) for side, players in on_court.items()}
        score = {"home": 0, "away": 0}
        for play in played.plays:
            box_score.add(play)
            then = sum(map(length, range(1, play.period + 1))) - play.clock_seconds
            for player in playing["home"] | playing["away"]:
                seconds[player] += then - now
            now = then
            if play.kind == "substitution":
                playing[play.side] = (playing[play.side] - {play.player}) | ({play.other} - {None})
            after = {"home": play.home_score, "away": play.away_score}
            for side in score:
                for player in playing[side]:
                    plus_minus[player] += after[side] - score[side]
                for player in playing[OTHER[side]]:
                    plus_minus[player] -= after[side] - score[side]
            score = after

        assert set(box_score.of) == {p for p, of in expected.items() if seconds[p] or sum(of.values())} | {
            *on_court["home"], *on_court["away"]
        } | {play.other for play in played.plays if play.kind == "substitution" and play.other}
        for player, of in box_score.of.items():
            assert (of["seconds"], of["plus_minus"]) == (seconds[player], plus_minus[player])
            for name in FIGURES[1:-1]:
                names = BY_ZONE.get(name, (name,))
                assert of[name] == sum(expected.get(player, Counter())[one] for one in names), name


def test_the_figures_are_in_the_order_every_reader_expects():
    documented = Path(__file__).parents[3] / "docs/live-statistics.json"
    assert list(FIGURES) == json.loads(documented.read_text())


def test_the_public_row_is_right_at_every_turn():
    for seed in range(40):
        of = teams(seed * 100, 8 + seed % 5)
        live = Live.start(seed, of, STARTS_AT, Random(seed))
        home = {player.id for player in of["home"]}
        before, last_play, second = None, None, 0
        while not live.over:
            second += 5
            plays = live.advance(at(second))
            row = live.saved()
            last_play = plays[-1] if plays else last_play
            assert all(play.after_ms < second * 1000 for play in plays)
            score = (sum(row.home_periods), sum(row.away_periods))
            assert score == (last_play.home_score, last_play.away_score)
            clock = (len(row.home_periods), -row.clock_seconds)
            # The clock runs on between two plays, by no more than the time that has passed.
            if last_play.kind != "quarter_end":
                assert clock >= (last_play.period, -last_play.clock_seconds)
                assert last_play.clock_seconds - row.clock_seconds <= second - last_play.after_ms // 1000
            assert before is None or clock >= before
            before = clock
            of_player = {
                number: dict(zip(FIGURES, row.statistics[i * 15 : i * 15 + 15], strict=True))
                for i, number in enumerate(row.player_ids)
            }
            points = Counter()
            for number, of_one in of_player.items():
                points[number in home] += (
                    2 * of_one["twos_made"] + 3 * of_one["threes_made"] + of_one["free_throws_made"]
                )
            assert (points[True], points[False]) == (sum(row.home_periods), sum(row.away_periods))
            assert {*row.on_court} <= {*row.player_ids}
            if len(of["home"]) == 12:
                gone = sum(map(length, range(1, len(row.home_periods) + 1))) - row.clock_seconds
                assert sum(of_one["seconds"] for of_one in of_player.values()) == 10 * gone


def test_the_clock_shown_runs_at_the_pace_of_time():
    """Between two plays it may stand still, or lose a second each second, never more: it is
    never further from the next play's clock than the time left until that play."""
    for seed in range(20):
        live = Live.start(seed, teams(seed * 100), STARTS_AT, Random(seed))
        shown, second = [], 0
        while not live.over:
            second += 1
            for play in live.advance(at(second)):
                for period, clock, then in shown:
                    if period == play.period:
                        assert 0 <= clock - play.clock_seconds <= play.after_ms // 1000 + 1 - then
                shown = []
            row = live.saved()
            shown.append((len(row.home_periods), row.clock_seconds, second))


def test_what_was_saved_does_not_move_with_the_match():
    live = Live.start(1, teams(100), STARTS_AT, Random(3))
    live.advance(at(600))
    saved, text = live.saved(), json.dumps(live.saved())
    for second in range(605, 3000, 5):
        live.advance(at(second))
    assert json.dumps(saved) == text


def test_a_play_a_few_seconds_after_the_last_turn_does_not_move_the_clock_back():
    live = Live.start(1, teams(100), STARTS_AT, Random(3))
    live.advance(at(300))
    saved = live.saved()
    assert live.advance(at(299)) == []
    assert live.saved() == saved


@pytest.mark.parametrize(("late", "from_its_time"), [(1, True), (60, True), (61, False), (9000, False)])
def test_a_match_over_a_minute_late_is_played_from_now(late, from_its_time):
    live = Live.start(1, teams(100), STARTS_AT, Random(3))
    plays = live.advance(at(late))

    assert live.began_at == (STARTS_AT if from_its_time else at(late - 1))
    assert plays[0].kind == "tip_off"
    assert plays[0].after_ms == 0
    assert all(live.began_at + timedelta(milliseconds=play.after_ms) < at(late) for play in plays)


def test_a_match_without_an_engine_stands_still():
    of = teams(100)
    live = Live.start(1, of, STARTS_AT, Random(3))
    live.advance(at(40))
    live.advance(at(80))
    saved = stored(live)
    for away in (3, 50, 7200):
        resumed = Live.resume(saved, of, at(80 + away), Random(4))
        assert resumed.advance(at(80 + away)) == []
        assert stored(resumed) == saved
        new = resumed.advance(at(80 + away + 40))
        assert new
        # Nothing is dated while nobody played.
        first = resumed.began_at + timedelta(milliseconds=new[0].after_ms)
        assert at(80 + away - 1) <= first <= at(80 + away + 40)


def test_a_program_asleep_for_an_hour_does_not_catch_up():
    live = Live.start(1, teams(100), STARTS_AT, Random(3))
    live.advance(at(30))
    before = live.saved().clock_seconds
    live.advance(at(3630))
    assert before - live.saved().clock_seconds <= 1
    assert math.isclose((live.began_at - STARTS_AT).total_seconds(), 3599)
