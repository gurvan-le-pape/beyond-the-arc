"""The kinds of plays, by the names the database keeps, and what each is worth.

A play names a player and sometimes another: who shot and who passed, or blocked, or fouled;
who stole and who lost the ball; who fouled and who was fouled; who leaves and who comes on, if
anybody does.
"""

THREE, PAINT, MIDRANGE = "three", "paint", "midrange"

MADE_SHOTS = {
    "made_catch_and_shoot_three": THREE,
    "made_step_back_three": THREE,
    "made_layup": PAINT,
    "made_dunk": PAINT,
    "made_fadeaway": MIDRANGE,
    "made_pull_up_jump_shot": MIDRANGE,
}
# The shot is good, and there is one free throw to take.
AND_ONES = {"3_point_and_1": THREE, "2_point_int_and_1": PAINT, "2_point_ext_and_1": MIDRANGE}
# A `blocked_shot` is missed too, from a place its name does not tell.
MISSED_SHOTS = {
    "missed_catch_and_shoot_three": THREE,
    "missed_step_back_three": THREE,
    "missed_layup": PAINT,
    "missed_dunk": PAINT,
    "missed_fadeaway": MIDRANGE,
    "missed_pull_up_jump_shot": MIDRANGE,
}
# The shot does not count, and is taken again from the free throw line.
SHOOTING_FOULS = {
    "3_point_shooting_foul": THREE,
    "2_point_int_shooting_foul": PAINT,
    "2_point_ext_shooting_foul": MIDRANGE,
}

# The ball lost by the player named. A `steal` names who took it first, and who lost it second.
BALL_LOST = {"traveling", "carrying", "double_dribble", "bad_pass", "shot_clock_violation"}
# Each loses the ball too.
OFFENSIVE_FOULS = {"offensive_foul", "charging_foul", "illegal_screen"}
DEFENSIVE_FOULS = {"blocking_foul", "pushing_foul", "reaching_foul"}
# Two of these, whichever they are, send a player off. Either side may commit the first, and the
# defence the second. The side that had the ball keeps it after the free throws.
TECHNICAL, UNSPORTSMANLIKE = "technical_foul", "unsportsmanlike_foul"
SERIOUS_FOULS = {TECHNICAL, UNSPORTSMANLIKE}

# These name who fouled second, after the shooter. The others name them first.
FOULS_ON_A_SHOT = {*SHOOTING_FOULS, *AND_ONES}
FOULS = OFFENSIVE_FOULS | DEFENSIVE_FOULS | SERIOUS_FOULS | FOULS_ON_A_SHOT


def points(kind: str) -> int:
    """What the play adds to the score."""
    if kind == "free_throw_made":
        return 1
    zone = MADE_SHOTS.get(kind) or AND_ONES.get(kind)
    return 0 if zone is None else _worth(zone)


def free_throws(kind: str, *, in_the_bonus: bool) -> int:
    """How many free throws the play gives. `in_the_bonus`, its team has fouled too often."""
    if kind in AND_ONES or kind == TECHNICAL:
        return 1
    if kind == UNSPORTSMANLIKE or kind in DEFENSIVE_FOULS and in_the_bonus:
        return 2
    return _worth(SHOOTING_FOULS[kind]) if kind in SHOOTING_FOULS else 0


def _worth(zone: str) -> int:
    return 3 if zone == THREE else 2
