"""
Who has the ball, in simulated matches, read back from the events alone.

Each event names its players by role, and one of them tells which side was
attacking: the shooter on a shot, a free throw or a ball handler's turnover,
the victim of a steal, the fouler on an offensive foul, the fouled player on
a defensive one. The rules below are basketball's, written out here rather
than taken from the simulator: who attacks next after a basket, a turnover,
a rebound or a shooting foul, who opens each period, and how many free
throws a foul on a shot gives.
"""

import random

import pytest

from tests.season_sample import ROSTER_SIZE, STARTS_AT, build_generator, roster

MADE_FIELD_GOALS = {
    "made_layup", "made_dunk", "made_fadeaway", "made_pull_up_jump_shot",
    "made_catch_and_shoot_three", "made_step_back_three",
}
MISSED_SHOTS = {
    "missed_layup", "missed_dunk", "missed_fadeaway", "missed_pull_up_jump_shot",
    "missed_catch_and_shoot_three", "missed_step_back_three", "blocked_shot",
}
BALL_HANDLER_TURNOVERS = {"traveling", "carrying", "double_dribble", "bad_pass", "shot_clock_violation"}
OFFENSIVE_FOULS = {"offensive_foul", "charging_foul", "illegal_screen"}
DEFENSIVE_FOULS = {"blocking_foul", "pushing_foul", "reaching_foul"}
FREE_THROWS_FOR = {
    "3_point_shooting_foul": 3, "2_point_ext_shooting_foul": 2, "2_point_int_shooting_foul": 2,
    "3_point_and_1": 1, "2_point_ext_and_1": 1, "2_point_int_and_1": 1,
}
FREE_THROWS = {"free_throw_made", "free_throw_missed"}
# Nobody's possession: they neither show who attacks nor hand the ball over.
NEUTRAL = {"tip_off", "quarter_end", "substitution", "technical_foul"}

# The player whose side was attacking, by event type.
ATTACKER_ROLE = {
    **dict.fromkeys(MADE_FIELD_GOALS | MISSED_SHOTS - {"blocked_shot"}, "shooter"),
    **dict.fromkeys(BALL_HANDLER_TURNOVERS | FREE_THROWS | set(FREE_THROWS_FOR) | {"inbound"}, "shooter"),
    "blocked_shot": "blocked",
    "steal": "victim",
    **dict.fromkeys(OFFENSIVE_FOULS, "fouler"),
    **dict.fromkeys(DEFENSIVE_FOULS, "victim"),
    "offensive_rebound": "rebounder",
}


@pytest.fixture(scope="module")
def matches():
    random.seed(11)
    generator = build_generator()
    played = []
    # Ids from 100: a database id is never 0, and the simulator's own
    # `if … and shooter_id` would skip the free throws of a player 0.
    for i in range(1, 101):
        base = i * 100
        result = generator.simulate(roster(base), roster(base + ROSTER_SIZE), STARTS_AT)
        played.append((result.events, base))
    return played


def side(player_id: int, base: int) -> str:
    return "home" if player_id < base + ROSTER_SIZE else "away"


def other(team: str) -> str:
    return "away" if team == "home" else "home"


def attacker(event, base: int) -> str | None:
    """The side attacking when `event` happened, or None for a neutral event."""
    if event.event_type == "defensive_rebound":
        return other(side(event.player_roles["rebounder"], base))
    role = ATTACKER_ROLE.get(event.event_type)
    return side(event.player_roles[role], base) if role else None


def plays(events, base):
    """The events that show who attacks, with that side, in match order."""
    return [(e, attacker(e, base)) for e in events if e.event_type not in NEUTRAL]


def ball_after(play, team, following):
    """
    Who must attack once `play`, by `team`, is over; None when the rules leave
    it to the next play (a missed shot's rebound). `following` are the plays
    after it, for a shooting foul's free throws.
    """
    kind = play.event_type
    if kind in MADE_FIELD_GOALS or kind in BALL_HANDLER_TURNOVERS | OFFENSIVE_FOULS | {"steal"}:
        return other(team)
    if kind == "defensive_rebound":
        return other(team)
    if kind in FREE_THROWS_FOR:
        last = following[FREE_THROWS_FOR[kind] - 1][0]
        return other(team) if last.event_type == "free_throw_made" else None
    if kind in FREE_THROWS or kind in MISSED_SHOTS:
        return None
    return team  # offensive rebound, defensive foul, inbound: the attack goes on


def test_the_tip_off_winner_attacks_first(matches):
    for events, base in matches:
        tip_off = next(e for e in events if e.event_type == "tip_off")
        first = plays(events, base)[0]
        assert first[1] == side(tip_off.player_roles["winner"], base)


def test_the_ball_goes_where_the_rules_send_it(matches):
    """After a basket or a turnover the other side attacks; after a rebound the
    rebounder's; after a shooting foul whose last free throw goes in, the other."""
    checked = 0
    for events, base in matches:
        # Within a period only: the next period opens by the arrow instead.
        periods, current = [], []
        for e in events:
            if e.event_type == "quarter_end":
                periods.append(current)
                current = []
            else:
                current.append(e)
        for period in periods:
            sequence = plays(period, base)
            for index, (play, team) in enumerate(sequence):
                following = sequence[index + 1:]
                if play.event_type in FREE_THROWS:
                    continue
                expected = ball_after(play, team, following)
                if expected is None:
                    continue
                skip = FREE_THROWS_FOR.get(play.event_type, 0)
                if len(following) <= skip:
                    continue
                nxt, nxt_team = following[skip]
                assert nxt_team == expected, (
                    f"after {play.event_type} by {team}, {nxt.event_type} by {nxt_team}"
                )
                checked += 1
    assert checked > 10_000


def test_each_period_after_the_first_opens_by_the_alternating_arrow(matches):
    """The tip-off loser opens the even periods, the winner the odd ones,
    overtime included."""
    overtime_seen = False
    for events, base in matches:
        winner = side(next(e for e in events if e.event_type == "tip_off").player_roles["winner"], base)
        period = 1
        for index, e in enumerate(events):
            if e.event_type != "quarter_end":
                continue
            period += 1
            rest = plays(events[index + 1:], base)
            if not rest:
                continue
            overtime_seen |= period > 4
            assert rest[0][1] == (winner if period % 2 == 1 else other(winner)), f"period {period}"
    assert overtime_seen


def test_a_foul_on_a_shot_sends_its_shooter_to_the_line_for_the_shot_s_worth(matches):
    """Three free throws for a foul on a three, two on a two, one after an and-one."""
    seen = set()
    for events, _base in matches:
        for index, e in enumerate(events):
            count = FREE_THROWS_FOR.get(e.event_type)
            if count is None:
                continue
            seen.add(e.event_type)
            after = [x for x in events[index + 1:] if x.event_type != "substitution"]
            shots = after[:count]
            assert [x.event_type in FREE_THROWS for x in shots] == [True] * count, e.event_type
            assert {x.player_roles["shooter"] for x in shots} == {e.player_roles["shooter"]}
            assert len(after) == count or after[count].event_type not in FREE_THROWS
    assert seen == set(FREE_THROWS_FOR)
