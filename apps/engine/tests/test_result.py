"""A match counted again from its plays alone, without a database."""

from random import Random

import pytest
from tests.saved_matches import STARTS_AT, teams

from engine.match import notes
from engine.match.live import Live
from engine.match.result import count_again
from engine.match.storage import StoredPlay
from engine.shared.plays import MADE_SHOTS, points


def over(seed):
    """A whole match: what was added up while it was played, its teams and its plays."""
    of = teams(seed * 100 + 1, 8 + seed % 5)
    live = Live.start(seed, of, STARTS_AT, Random(seed))
    plays = [StoredPlay.of(play) for play in live.play_to_the_end()]
    return live.saved(), of, plays


def place_of(plays, true, after=40):
    """Of the first play from there on of which this is true."""
    return next(i for i, play in enumerate(plays) if i >= after and true(play))


def change(plays, true, **fields):
    i = place_of(plays, true)
    plays[i] = plays[i]._replace(**{name: value(plays[i]) for name, value in fields.items()})


def scores(play):
    return points(play.kind) > 0


def test_plays_that_make_the_match_are_its_result():
    seen = set()
    for seed in range(120):
        saved, of, plays = over(seed)
        result = count_again(saved, of, plays)
        assert (result.home_periods, result.away_periods) == (saved.home_periods, saved.away_periods)
        assert [figure for line in result.statistics.values() for figure in line] == saved.statistics
        assert list(result.statistics) == saved.player_ids
        assert result.plays == plays
        seen.add(len(result.home_periods))
    assert {4, 5} <= seen


def _stranger(plays, _):
    change(plays, lambda p: p.player_id and not p.other_player_id, player_id=lambda _: 999_999)


def _other_side(plays, _):
    change(plays, lambda p: p.kind == "defensive_rebound", side=lambda p: {"home": "away", "away": "home"}[p.side])


def _from_the_bench(plays, of):
    """Given to a teammate who has not come on yet."""
    i = place_of(plays, lambda p: p.kind == "defensive_rebound", after=0)
    seen = {id_ for play in plays[: i + 1] for id_ in (play.player_id, play.other_player_id)}
    bench = sorted(of[plays[i].side], key=lambda player: player.level)
    plays[i] = plays[i]._replace(player_id=next(p.id for p in bench if p.id not in seen))


def _passed_by_the_other_team(plays, of):
    i = place_of(plays, lambda p: p.kind in MADE_SHOTS and p.other_player_id)
    other = {"home": "away", "away": "home"}[plays[i].side]
    on_court = [p.player_id for p in plays[:i] if p.side == other and p.kind == "defensive_rebound"]
    plays[i] = plays[i]._replace(other_player_id=on_court[-1])


def _comes_on_twice(plays, _):
    """Another change of the same team brings on who has just come on."""
    i = place_of(plays, lambda p: p.kind == "substitution" and p.other_player_id)
    j = place_of(plays, lambda p: p.kind == "substitution" and p.side == plays[i].side, after=i + 1)
    plays[j:j] = [plays[j]._replace(other_player_id=plays[i].other_player_id)]


def _two_baskets_swapped(plays, _):
    i = place_of(plays, scores)
    j = place_of(plays, scores, after=i + 1)
    plays[i], plays[j] = plays[j], plays[i]


def _a_period_earlier(plays, _):
    i = place_of(plays, lambda p: p.period == 2)
    plays[i + 3] = plays[i + 3]._replace(period=1)


def _clock_back(plays, _):
    i = place_of(plays, lambda p: p.kind == "timeout" or p.kind == "defensive_rebound")
    plays[i] = plays[i]._replace(clock_seconds=plays[i - 1].clock_seconds + 1)


def _two_periods_swapped(plays, _):
    first, second = ([p for p in plays if p.period == n] for n in (1, 2))
    plays[: len(first) + len(second)] = [*second, *first]


def _unfinished(plays, _):
    plays.pop()


def _without_its_last_period(plays, _):
    plays[:] = [play for play in plays if play.period < 4]


def _one_more_period(plays, _):
    last = plays[-1]
    plays.append(last._replace(period=last.period + 1, clock_seconds=0))


DAMAGES = {
    "a point more": (
        lambda plays, _: change(plays, scores, home_score=lambda p: p.home_score + 1),
        "a score out of order",
    ),
    "a point less": (
        lambda plays, _: change(plays, scores, away_score=lambda p: p.away_score - 1),
        "a score out of order",
    ),
    "a basket left out": (lambda plays, _: plays.pop(place_of(plays, scores)), "another number|a score"),
    "a player of neither team": (_stranger, "players"),
    "a player given to the other side": (_other_side, "not on court"),
    "a player on the bench": (_from_the_bench, "not on court"),
    "a pass from the other team": (_passed_by_the_other_team, "out of place"),
    "a player who comes on twice": (_comes_on_twice, "out of place|not on court|players"),
    "two baskets in the other order": (_two_baskets_swapped, "out of order"),
    "a play of the period before": (_a_period_earlier, "plays out of order"),
    "a clock that goes back": (_clock_back, "plays out of order"),
    "two periods in the other order": (_two_periods_swapped, "plays out of order"),
    "no last whistle": (_unfinished, "it is not over"),
    "three periods": (_without_its_last_period, "it is not over"),
    "a period after the end": (_one_more_period, "a play after its end"),
    "a player of no side": (lambda plays, _: change(plays, lambda p: p.player_id, side=lambda _: None), "no side"),
    "points of no side": (
        lambda plays, _: change(plays, lambda p: p.kind == "quarter_end", kind=lambda _: "made_dunk"),
        "no side",
    ),
    "a rebound that becomes a timeout": (
        lambda plays, _: change(plays, lambda p: p.kind == "offensive_rebound", kind=lambda _: "timeout"),
        "other statistics",
    ),
}


@pytest.mark.parametrize("name", DAMAGES)
def test_damaged_plays_are_refused_in_every_match(name):
    damage, what = DAMAGES[name]
    for seed in range(12):
        saved, of, plays = over(seed)
        damage(plays, of)
        # Its own count is not what gives it away.
        saved.engine_notes["plays"] = len(plays)
        with pytest.raises(notes.Damaged, match=f"Match {seed} cannot end: .*({what})"):
            count_again(saved, of, plays)


@pytest.mark.parametrize(
    ("damage", "what"),
    [
        (lambda saved: saved.home_periods.__setitem__(0, saved.home_periods[0] + 1), "another score"),
        (lambda saved: saved.away_periods.append(0), "another score"),
        (lambda saved: saved.statistics.__setitem__(-1, 99), "other statistics"),
        (lambda saved: saved.statistics.__setitem__(0, saved.statistics[0] + 1), "other statistics"),
        (lambda saved: saved.player_ids.__setitem__(0, 999_999), "other statistics"),
        (lambda saved: saved.engine_notes.__setitem__("plays", 3), "another number of plays"),
    ],
)
def test_totals_its_plays_do_not_make_are_refused(damage, what):
    saved, of, plays = over(3)
    damage(saved)
    with pytest.raises(notes.Damaged, match=what):
        count_again(saved, of, plays)


def test_an_overtime_follows_a_level_score_and_no_other():
    saved, of, plays = next(match for match in map(over, range(200)) if len(match[0].home_periods) > 4)
    count_again(saved, of, plays)
    fourth = [play for play in plays if play.period <= 4]
    saved.engine_notes["plays"] = len(fourth)
    with pytest.raises(notes.Damaged, match="it is not over"):
        count_again(saved, of, fourth)
