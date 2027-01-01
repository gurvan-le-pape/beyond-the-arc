"""Whole matches, read back from their plays. Basketball's rules are written out here, not
taken from the code that plays."""

import math
from collections import Counter
from itertools import pairwise, takewhile
from random import Random
from statistics import mean
from typing import NamedTuple
from unittest.mock import patch

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from tests.sample import figures, matches, play, team

from engine.match import draws
from engine.match.game import Game

MADE = {
    "made_layup": 2, "made_dunk": 2, "made_fadeaway": 2, "made_pull_up_jump_shot": 2,
    "made_catch_and_shoot_three": 3, "made_step_back_three": 3,
}
AND_ONE = {"2_point_int_and_1": 2, "2_point_ext_and_1": 2, "3_point_and_1": 3}
MISSED = {
    "missed_layup", "missed_dunk", "missed_fadeaway", "missed_pull_up_jump_shot",
    "missed_catch_and_shoot_three", "missed_step_back_three", "blocked_shot",
}
LOST = {"traveling", "carrying", "double_dribble", "bad_pass", "shot_clock_violation"}
OFFENSIVE_FOULS = {"offensive_foul", "charging_foul", "illegal_screen"}
DEFENSIVE_FOULS = {"blocking_foul", "pushing_foul", "reaching_foul"}
FREE_THROWS = {"free_throw_made", "free_throw_missed"}
GIVEN = {
    "3_point_shooting_foul": 3, "2_point_ext_shooting_foul": 2, "2_point_int_shooting_foul": 2,
} | dict.fromkeys(AND_ONE, 1)
SERIOUS_FOULS = {"technical_foul", "unsportsmanlike_foul"}
BY_THE_DEFENCE = {"steal", "defensive_rebound", "unsportsmanlike_foul"} | DEFENSIVE_FOULS
# They do not tell who has the ball.
NEUTRAL = {"tip_off", "quarter_end", "substitution", "timeout", "technical_foul"}
OTHER = {"home": "away", "away": "home"}


@pytest.fixture(scope="module")
def played():
    return list(matches(300, Random(11)))


@pytest.fixture(scope="module")
def fouled():
    """Enough matches for the rare fouls, and for those of overtimes."""
    return list(matches(1500, Random(12)))


class Foul(NamedTuple):
    index: int
    kind: str
    side: str
    player: object
    fouled: object
    # Free throws, and whether the side that had the ball keeps it after them.
    gives: int
    kept: bool
    sent_off: bool


def referee(match):
    """Each foul, with what the rules make of it, counted again from the plays alone."""
    side = dict.fromkeys(match.home, "home") | dict.fromkeys(match.away, "away")
    of_team, of_player, serious = Counter(), Counter(), Counter()
    for index, one in enumerate(match.plays):
        # The fouls of the fourth period still count in the overtimes.
        if one.kind == "quarter_end" and one.period < 4:
            of_team.clear()
        if one.kind not in GIVEN.keys() | OFFENSIVE_FOULS | DEFENSIVE_FOULS | SERIOUS_FOULS:
            continue
        player, fouled = (one.other, one.player) if one.kind in GIVEN else (one.player, one.other)
        of_team[side[player]] += 1
        of_player[player] += 1
        serious[player] += one.kind in SERIOUS_FOULS
        bonus = one.kind in DEFENSIVE_FOULS and of_team[side[player]] >= 5
        yield Foul(
            index, one.kind, side[player], player, fouled,
            (GIVEN | {"technical_foul": 1, "unsportsmanlike_foul": 2}).get(one.kind, 2 * bonus),
            one.kind in SERIOUS_FOULS,
            of_player[player] == 5 or serious[player] == 2,
        )


def without_kept_ball(plays):
    """Without the free throws after which the ball goes back to who had it."""
    kept, rest = False, []
    for one in plays:
        if one.kind in FREE_THROWS and kept:
            continue
        if one.kind != "substitution":
            kept = one.kind in SERIOUS_FOULS
        rest.append(one)
    return rest


def by_period(match):
    return [
        [one for one in match.plays if one.period == period]
        for period in range(1, match.periods + 1)
    ]


def with_ball(plays):
    """The plays that tell who attacks, with that side."""
    return [
        (one, OTHER[one.side] if one.kind in BY_THE_DEFENCE else one.side)
        for one in without_kept_ball(plays)
        if one.kind not in NEUTRAL
    ]


def length(period):
    return 600 if period <= 4 else 300


def seconds_played(one):
    return sum(map(length, range(1, one.period + 1))) - one.clock_seconds


def test_in_many_steps_or_in_one_it_is_the_same_match():
    for seed in range(40):
        whole = Game(team(1), team(13), Random(seed)).advance(math.inf)
        steps, game = Random(-seed - 1), Game(team(1), team(13), Random(seed))
        until, plays = -1, []
        while not game.over:
            until += steps.choice((1, 5, 5, 60, 600))
            new = game.advance(until)
            assert all(one.after_ms <= until * 1000 for one in new)
            plays += new
        assert plays == whole
        assert game.advance(math.inf) == []


def test_no_match_changes_another():
    """Each has chance of its own: played alone, or step by step beside another, it is the same."""
    alone = Game(team(1), team(13), Random(5)).advance(math.inf)
    game, beside = Game(team(1), team(13), Random(5)), Game(team(101), team(113), Random(6))
    plays = []
    for until in range(0, 9000, 5):
        beside.advance(until)
        plays += game.advance(until)
    assert game.over
    assert plays == alone


def test_between_equal_sides_levels_change_nothing(monkeypatch):
    """Not one play, whatever the level they share."""
    def played(level, seed):
        plays = Game(team(1, level), team(13, level), Random(seed)).advance(math.inf)
        return [one._replace(player=one.player and one.player.id, other=one.other and one.other.id)
                for one in plays]

    with_levels = [played(level, seed) for seed in range(20) for level in (0.8, 1.0, 1.3)]
    # Without the rule at all: not even a number is drawn for it. A hurried shot keeps its cost.
    turned = draws._is_turned
    monkeypatch.setattr(draws, "_is_turned", lambda kind, by, chance: by != 0 and turned(kind, by, chance))
    assert with_levels == [played(1.0, seed) for seed in range(20) for _ in range(3)]


def test_the_winner_of_the_tip_off_attacks_first_then_each_in_turn(played):
    overtimes = 0
    for match in played:
        winner = match.plays[0].side
        assert match.plays[0].kind == "tip_off"
        for number, plays in enumerate(by_period(match), 1):
            overtimes += number > 4
            assert with_ball(plays)[0][1] == (winner if number % 2 else OTHER[winner]), number
    assert overtimes


def has_ball_after(one, attacker, its_free_throws):
    """Who attacks once the play is over, or None when the next play decides it."""
    if its_free_throws:
        return OTHER[attacker] if its_free_throws[-1][0].kind == "free_throw_made" else None
    if one.kind in MISSED | FREE_THROWS:
        return None
    gone = one.kind in MADE | dict.fromkeys(LOST | OFFENSIVE_FOULS | {"steal", "defensive_rebound"})
    return OTHER[attacker] if gone else attacker


def test_the_ball_goes_where_the_rules_send_it(played):
    checked = Counter()
    for match in played:
        for plays in by_period(match):
            ball = with_ball(plays)
            for index, (one, attacker) in enumerate(ball):
                following = ball[index + 1 :]
                shots = []
                if one.kind in GIVEN.keys() | DEFENSIVE_FOULS:
                    shots = list(takewhile(lambda next_: next_[0].kind in FREE_THROWS, following))
                skipped = len(shots)
                if len(following) <= skipped:
                    continue
                if expected := has_ball_after(one, attacker, shots):
                    assert following[skipped][1] == expected, (one, following[skipped])
                    checked[one.kind] += 1
    assert checked.keys() >= {
        *MADE, *GIVEN, *LOST, *OFFENSIVE_FOULS, *DEFENSIVE_FOULS, "unsportsmanlike_foul", "steal"
    }


def test_a_miss_is_followed_by_a_rebound_and_a_whistle_by_an_inbound(played):
    """Or by the free throws of the whistle."""
    whistles = LOST | OFFENSIVE_FOULS | DEFENSIVE_FOULS | SERIOUS_FOULS | {"steal"}
    for match in played:
        for plays in by_period(match):
            real = [one.kind for one in plays if one.kind not in ("substitution", "timeout")]
            for before, after in pairwise(real):
                if before in MISSED:
                    assert after in {"offensive_rebound", "defensive_rebound", "quarter_end",
                                     "shot_clock_violation"}
                if before in whistles:
                    may_shoot = before in DEFENSIVE_FOULS | SERIOUS_FOULS
                    assert after in {"inbound", "quarter_end"} | (FREE_THROWS if may_shoot else set())


def test_a_foul_gives_the_free_throws_of_the_rules(fouled):
    """On a shot, as many as it was worth, or one if it went in; two from the fifth foul of the
    team in the period, overtimes going on with the fourth; none for a foul by the attack."""
    checked = Counter()
    for match in fouled:
        for foul in referee(match):
            after = [one for one in match.plays[foul.index + 1 :] if one.kind != "substitution"]
            shots = list(takewhile(lambda one: one.kind in FREE_THROWS, after))
            assert len(shots) == foul.gives, foul
            assert all(shot.side == OTHER[foul.side] for shot in shots)
            if foul.fouled and shots:
                assert {shot.player for shot in shots} == {foul.fouled}
            if foul.kept:
                checked[foul.kind, shots[-1].kind] += 1
                assert after[len(shots)].kind == "inbound"
            checked[foul.kind, foul.gives] += 1
            overtime = match.plays[foul.index].period > 4
            checked["overtime", foul.gives] += overtime and foul.kind in DEFENSIVE_FOULS
    for kind in DEFENSIVE_FOULS | {"overtime"}:
        assert checked[kind, 0]
        assert checked[kind, 2]
    for kind in SERIOUS_FOULS:
        assert checked[kind, "free_throw_made"]
        assert checked[kind, "free_throw_missed"]


def test_the_ball_stays_with_who_had_it_after_a_technical_foul(fouled):
    """Whichever side a technical foul is called on."""
    by = Counter()
    for match in fouled:
        for foul in referee(match):
            if foul.kind != "technical_foul":
                continue
            # An inbound tells who had the ball, when it is the last play before the foul.
            before = with_ball(match.plays[: foul.index])[-1:]
            for one, attacker in before:
                if one.kind == "inbound" and one.period == match.plays[foul.index].period:
                    after = next(one for one in match.plays[foul.index :] if one.kind == "inbound")
                    assert after.side == attacker
                    by[foul.side == attacker] += 1
    assert min(by[True], by[False]) > 20


def test_the_best_player_of_the_other_side_shoots_after_a_technical_foul(fouled):
    for match in fouled:
        on_court = starters(match)
        called = None
        for one in match.plays:
            if one.kind == "substitution":
                change(on_court, one)
            elif one.kind == "technical_foul":
                called = one
            elif called:
                assert one.kind in FREE_THROWS
                assert one.side == OTHER[called.side]
                assert one.player.level == max(player.level for player in on_court[one.side])
                called = None


def test_a_player_leaves_at_the_fifth_foul_or_the_second_serious_one(fouled):
    """Before the free throws, for the rest of the match, and nobody else is sent off."""
    reasons = Counter()
    for match in fouled:
        gone = set()
        sent_off = {foul.index: foul for foul in referee(match) if foul.sent_off}
        for index, one in enumerate(match.plays):
            assert not gone & {one.player, one.other}, one
            if index - 1 in sent_off:
                foul = sent_off[index - 1]
                assert (one.kind, one.side, one.player) == ("substitution", foul.side, foul.player)
                assert one.clock_seconds == match.plays[index - 1].clock_seconds
                gone.add(one.player)
                reasons[foul.kind in SERIOUS_FOULS, one.period > 4] += 1
    assert reasons[False, False] > 100
    assert reasons[False, True]
    assert reasons[True, False]


def starters(match):
    return {
        side: set(Game(match.home, match.away, Random(0)).coaches[side].on_court) for side in OTHER
    }


def change(on_court, one):
    """Nobody may come on, when the bench is empty."""
    on_court[one.side].remove(one.player)
    if one.other:
        assert one.other not in on_court[one.side]
        on_court[one.side].add(one.other)


SOME_FOULS = {"rebound": 0.2, "possession": 0.1, "dead_ball": 0.7}


@given(
    home=st.integers(2, 12), away=st.integers(2, 12), seed=st.integers(0, 2**32),
    serious=st.sampled_from((0.005, 0.5, 5)),
)
@settings(deadline=None, max_examples=150)
def test_two_players_always_remain(home, away, seed, serious):
    """Whatever the fouls: here most shots are fouled, and up to nine whistles in ten are for a
    technical or an unsportsmanlike foul. Somebody still wins."""
    whistles = draws.PLAYS_BETWEEN["possession", "dead_ball"] | dict.fromkeys(SERIOUS_FOULS, serious)
    with (
        patch.dict(draws.NEXT_STATES, {"shot_attempt": SOME_FOULS}),
        patch.dict(draws.PLAYS_BETWEEN, {("possession", "dead_ball"): whistles}),
    ):
        match = play(team(1)[:home], team(101)[:away], Random(seed))
    on_court = starters(match)
    left = {"home": home, "away": away}
    sent_off = {foul.index + 1 for foul in referee(match) if foul.sent_off}
    for index, one in enumerate(match.plays):
        assert (index in sent_off) <= (one.kind == "substitution")
        if one.kind == "substitution":
            change(on_court, one)
            left[one.side] -= index in sent_off
            assert one.other or left[one.side] < 5
        for side, players in on_court.items():
            assert len(players) == min(5, left[side]) >= 2
    assert match.score[0] != match.score[1]


def test_with_two_left_the_foul_goes_to_who_may_still_take_it():
    """To nobody else, and when neither may, no foul is called."""
    for first, second, kind, may in (
        (4, 3, "pushing_foul", [1]), (4, 4, "pushing_foul", []), (3, 4, "3_point_and_1", [0]),
    ):
        game = Game(team(1)[:2], team(13), Random(1))
        game.advance(1)
        game._attacker = "away"
        pair = game.coaches["home"].on_court
        for player, count in zip(pair, (first, second), strict=True):
            for _ in range(count):
                game._fouls["home"].add("reaching_foul", player)
        assert game._foulers(kind) == [pair[index] for index in may]
        # A third one on the bench, and anybody may.
        game.coaches["home"]._bench = [team(50)[0]]
        assert game._foulers(kind) == pair


def test_players_sent_off_with_no_bench_leave_their_place_empty():
    game = Game(team(1)[:5], team(13), Random(1))
    game.advance(1)
    game._new_plays, game._attacker = [], "away"
    player = game.coaches["home"].on_court[0]
    for _ in range(4):
        game._fouls["home"].add("reaching_foul", player)
    while player in game.coaches["home"].on_court:
        game._at_the_line = None
        game._play("pushing_foul", "dead_ball")
    assert game._new_plays[-1][:4] == ("substitution", "home", player, None)
    assert len(game.coaches["home"].on_court) == 4
    assert game.advance(math.inf)[-1].kind == "quarter_end"


def test_a_foul_by_the_attack_never_gives_free_throws():
    game = Game(team(1), team(13), Random(1))
    game.advance(1)
    for _ in range(9):
        game._play("charging_foul", "dead_ball")
        assert game._at_the_line is None


def test_the_score_follows_the_plays_and_somebody_wins(played):
    for match in played:
        score = {"home": 0, "away": 0}
        for one in match.plays:
            worth = (MADE | AND_ONE | {"free_throw_made": 1}).get(one.kind, 0)
            if worth:
                score[one.side] += worth
            assert (one.home_score, one.away_score) == (score["home"], score["away"])
        assert score["home"] != score["away"]
        for side, players in (("home", match.home), ("away", match.away)):
            of = figures(match.plays)
            assert sum(of[player]["points"] for player in players if player in of) == score[side]


def test_the_points_of_each_period_add_up_to_the_score():
    for seed in range(20):
        game = Game(team(1), team(13), Random(seed))
        last = game.advance(math.inf)[-1]
        assert len(game.periods["home"]) == len(game.periods["away"]) == game.period >= 4
        assert game.score == {"home": last.home_score, "away": last.away_score}


def test_a_period_ends_on_its_buzzer_and_overtimes_follow_a_level_score(played):
    for match in played:
        ends = [one for one in match.plays if one.kind == "quarter_end"]
        assert [one.period for one in ends] == list(range(1, len(ends) + 1))
        assert {one.clock_seconds for one in ends} == {0}
        assert len(ends) >= 4
        assert match.plays[-1] == ends[-1]
        assert all(one.home_score == one.away_score for one in ends[3:-1])


def test_the_clocks_never_go_back_and_the_game_s_is_never_ahead(played):
    for match in played:
        times = [one.after_ms for one in match.plays]
        assert all(before < after for before, after in pairwise(times))
        game = [seconds_played(one) for one in match.plays]
        assert game == sorted(game)
        assert all(second * 1000 <= time for second, time in zip(game, times, strict=True))
        assert all(0 <= one.clock_seconds <= length(one.period) for one in match.plays)


def test_breaks_last_two_minutes_and_half_time_fifteen(played):
    for match in played:
        for before, after in pairwise(match.plays):
            if before.kind == "quarter_end":
                seconds = (after.after_ms - before.after_ms) / 1000
                assert seconds >= (900 if before.period == 2 else 120)


def test_a_basket_stops_the_clock_in_the_last_two_minutes_only(played):
    stopped = Counter()
    for match in played:
        for before, after in pairwise(match.plays):
            if before.kind in MADE and before.period == after.period and after.kind != "timeout":
                late = before.period >= 4 and before.clock_seconds <= 120
                by_everybody_s_clock = after.after_ms // 1000 - before.after_ms // 1000
                waited = by_everybody_s_clock - (before.clock_seconds - after.clock_seconds)
                assert 3 <= waited <= 8 if late else waited == 0, (before, after)
                stopped[late] += 1
    assert stopped[True] > 500


def test_a_match_lasts_as_long_as_an_amateur_one(played):
    minutes = [match.plays[-1].after_ms / 60_000 for match in played if match.periods == 4]
    assert 75 <= mean(minutes) <= 100
    assert min(minutes) > 65


def test_players_change_at_a_break_a_timeout_or_before_an_inbound(played):
    """Never with the ball in play, nor with a free throw still to take."""
    moments = Counter()
    for match in played:
        sent_off = {match.plays[foul.index + 1] for foul in referee(match) if foul.sent_off}
        for plays in by_period(match):
            for index, one in enumerate(plays):
                if one.kind != "substitution" or one in sent_off:
                    continue
                before = [other for other in plays[:index] if other.kind != "substitution"]
                after = [other for other in plays[index:] if other.kind != "substitution"]
                if not before:
                    moments["break"] += 1
                    assert one.period > 1
                    assert one.clock_seconds == length(one.period)
                elif before[-1].kind == "timeout":
                    moments["timeout"] += 1
                    assert one.after_ms // 1000 == before[-1].after_ms // 1000
                else:
                    moments["dead ball"] += 1
                    assert after[0].kind == "inbound", (before[-1], one, after[0])
                    assert one.clock_seconds == before[-1].clock_seconds == after[0].clock_seconds
    assert min(moments[moment] for moment in ("break", "timeout", "dead ball")) > 100


def test_a_change_that_is_due_waits_for_the_ball_to_be_dead():
    """Through a shot, its rebound and the free throws of a foul, for both sides."""
    for kind, following in (
        ("missed_layup", "rebound"), ("offensive_rebound", "possession"),
        ("made_layup", "possession"), ("2_point_int_shooting_foul", "dead_ball"),
    ):
        for seed in range(50):
            game = Game(team(1), team(13), Random(seed))
            game.advance(1)
            game._new_plays = []
            game._played = game._elapsed = 300
            game._play(kind, following)
            plays = []
            while not any(one.kind == "substitution" for one in plays):
                plays += game.advance(game._elapsed + 1)
            first = next(at for at, one in enumerate(plays) if one.kind == "substitution")
            changes = [one for one in plays[first:] if one.kind == "substitution"]
            assert {one.side for one in changes} == {"home", "away"}
            assert plays[first - 1].kind == "timeout" or plays[first + len(changes)].kind == "inbound"


def test_five_players_a_side_and_only_they_play(played):
    for match in played:
        on_court = starters(match)
        for one in match.plays:
            if one.kind == "substitution":
                change(on_court, one)
            elif one.player:
                assert one.player in on_court[one.side]
                assert one.other is None or one.other in on_court["home"] | on_court["away"]
            assert len(on_court["home"]) == len(on_court["away"]) == 5


def test_a_second_player_is_a_teammate_for_an_assist_and_an_opponent_otherwise(played):
    seen = Counter()
    for match in played:
        side = dict.fromkeys(match.home, "home") | dict.fromkeys(match.away, "away")
        for one in match.plays:
            if one.other:
                teammate = one.kind in MADE or one.kind == "substitution"
                assert one.other != one.player
                assert (side[one.other] == one.side) == teammate, one
                seen[one.kind] += 1
    assert seen.keys() >= {
        *MADE, *GIVEN, *OFFENSIVE_FOULS, *DEFENSIVE_FOULS, "unsportsmanlike_foul", "steal",
        "blocked_shot",
    }


def left_to_shoot(one, after, left, loose):
    """The shot clock once the play is over, from what was left at that moment. `after` is the
    next play, and `loose` the last miss, block or free throw."""
    gone = LOST | OFFENSIVE_FOULS | {"steal", "defensive_rebound", "free_throw_made"}
    if one.kind in MADE or one.kind in gone:
        return 24
    if one.kind == "offensive_rebound":
        return left if loose == "blocked_shot" else 14
    if one.kind == "unsportsmanlike_foul":
        return 14
    # The inbound after a technical foul tells whose it was: the ball stays where it was.
    by_the_defence = one.kind == "technical_foul" and after and after.side != one.side
    return max(14, left) if one.kind in DEFENSIVE_FOULS or by_the_defence else left


def with_shot_clock(match):
    """Each play with the next one of its period, what the shot clock shows when it comes, worked
    out again from the plays, and the last miss, block or free throw if the ball is loose."""
    for number, plays in enumerate(by_period(match), 1):
        told = [
            one for one in without_kept_ball(plays) if one.kind not in NEUTRAL - {"technical_foul"}
        ]
        left, loose, before = 24, None, length(number) - 1
        for one, after in zip(told, [*told[1:], None], strict=True):
            # Nobody has the ball between a shot that touched the rim and its rebound.
            if loose in MISSED - {"blocked_shot"} | {"free_throw_missed"}:
                left = 24
            left -= before - one.clock_seconds
            before = one.clock_seconds
            yield one, after, left, loose
            left = left_to_shoot(one, after, left, loose)
            loose = one.kind if one.kind in MISSED | FREE_THROWS else None


def test_nobody_has_the_ball_longer_than_the_shot_clock_allows(played):
    """It runs out exactly when it is called."""
    ran_out, blocks_recovered, inbounds = 0, 0, Counter()
    for match in played:
        for one, _, left, loose in with_shot_clock(match):
            called = one.kind == "shot_clock_violation"
            assert left == 0 if called else left > 0, (one, left)
            # A side that has the ball shoots in time: it runs out while the ball is loose.
            assert not called or loose == "blocked_shot"
            ran_out += called
            blocks_recovered += one.kind == "offensive_rebound" and loose == "blocked_shot"
            inbounds[left] += one.kind == "inbound"
    assert ran_out > 50
    assert blocks_recovered > 100
    # A new attack, a foul by the defence, a technical foul by the side that keeps the ball.
    assert inbounds.keys() >= {24, 14}
    assert min(inbounds) < 14


def test_a_side_in_a_hurry_shoots_while_it_can():
    """Three seconds are enough for a shot, one is not."""
    ends = {1: set(), 3: set(), 6: set()}
    for left, kinds in ends.items():
        for seed in range(300):
            game = Game(team(1), team(13), Random(seed))
            game.advance(1)
            game._shot_clock = left
            game._enter("possession")
            plays = []
            while not plays:
                game._step()
                plays = [one for one in game._new_plays if one.kind not in ("tip_off", "timeout")]
            kinds.add(plays[0].kind)
    assert ends[1] == {"shot_clock_violation"}
    assert not {"shot_clock_violation"} & (ends[3] | ends[6])
    assert ends[3] & set(MADE)


def test_a_block_taken_back_late_is_followed_by_a_shot_at_once():
    """Six seconds or less: a shot, or a foul on it, within two seconds and in time, and fewer go
    in. With seven, the side plays on."""
    shots = MADE.keys() | MISSED | GIVEN.keys()
    chosen, later = {left: Counter() for left in range(1, 8)}, Counter()
    for match in matches(800, Random(21)):
        hurried = None
        for one, after, left, loose in with_shot_clock(match):
            taken_back = one.kind == "offensive_rebound" and loose == "blocked_shot"
            if hurried and hurried.period == one.period and one is not hurried:
                later[one.kind] += 1
            # The end of the period may come first.
            if taken_back and left <= 7 < one.clock_seconds:
                chosen[left][after.kind] += 1
                if left <= 6:
                    hurried = after
                    assert after.kind in shots, (left, after)
                    assert one.clock_seconds - after.clock_seconds <= min(2, left - 1)
    assert min(kinds.total() for kinds in chosen.values()) > 30
    assert not chosen[7].keys() <= shots
    late = sum((chosen[left] for left in range(1, 7)), Counter())
    assert 0.22 <= going_in(late) <= 0.37
    # The next ones of the period are shots like any other.
    assert 0.42 <= going_in(later) <= 0.48


def going_in(kinds):
    made = sum(kinds[kind] for kind in MADE)
    return made / (made + sum(kinds[kind] for kind in MISSED - {"blocked_shot"}))


def test_a_hurried_shot_loses_fifteen_points_in_a_hundred():
    """30 in a hundred go in, instead of 45."""
    kinds = Counter()
    for seed in range(12_000):
        game = Game(team(1, 1.0), team(13, 1.0), Random(seed))
        game.advance(1)
        game._new_plays, game._shot_clock = [], 6
        game._play("offensive_rebound", "possession")
        game._step()
        kinds[game._new_plays[1].kind] += 1
    assert going_in(kinds) == pytest.approx(0.305, abs=0.025)


def test_a_side_with_little_time_after_a_whistle_may_still_lose_the_ball():
    """Only a block taken back makes it shoot at once."""
    after = set()
    for seed in range(100):
        game = Game(team(1), team(13), Random(seed))
        game.advance(1)
        game._new_plays, game._shot_clock = [], 6
        game._play("inbound", "possession")
        while len(game._new_plays) < 2:
            game._step()
        after.add(game._new_plays[1].kind)
    assert after & {"steal", "bad_pass"}


def test_a_team_calls_no_more_timeouts_than_it_has(played):
    called = Counter(
        (index, one.side, "first half" if one.period <= 2 else "second" if one.period <= 4 else one.period)
        for index, match in enumerate(played)
        for one in match.plays
        if one.kind == "timeout"
    )
    for (_, _, when), count in called.items():
        assert count <= {"first half": 2, "second": 3}.get(when, 1)
    assert 3 <= called.total() / len(played) <= 8


def test_a_timeout_answers_a_basket_and_lasts_a_minute(played):
    for match in played:
        plays = [one for one in match.plays if one.kind != "substitution"]
        for before, one, after in zip(plays, plays[1:], plays[2:], strict=False):
            if one.kind == "timeout":
                assert before.kind in MADE
                assert before.side == OTHER[one.side]
                assert one.player is None
                assert after.after_ms - one.after_ms >= 60_000


@pytest.mark.parametrize(
    ("clock", "left", "called"),
    [(121, 3, 3), (120, 3, 2), (119, 3, 2), (1, 3, 2), (120, 2, 2), (120, 1, 1), (120, 0, 0)],
)
def test_from_two_minutes_in_the_fourth_a_team_has_two_timeouts_at_most(clock, left, called):
    """Those it has used are not given back, and the other team keeps its own."""
    game = Game(team(1), team(13), Random(1))
    while game.period < 4:
        game.advance(game._elapsed + 1)
    game._new_plays, game._attacker = [], "home"
    game._played, game._timeouts = 2400 - clock, {"home": left, "away": 3}
    for _ in range(200):
        game._run["away"] = 9
        game._consider_timeout()
    assert [one.side for one in game._new_plays if one.kind == "timeout"] == ["home"] * called
    assert game._timeouts == {"home": 0, "away": 3}


def test_an_overtime_gives_one_timeout_whatever_was_left():
    game = Game(team(1), team(13), Random(1))
    while game.period < 4:
        game.advance(game._elapsed + 1)
    game._timeouts = {"home": 3, "away": 0}
    game._open_period()
    assert game._timeouts == {"home": 1, "away": 1}
