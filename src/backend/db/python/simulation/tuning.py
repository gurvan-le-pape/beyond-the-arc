"""
Every number that shapes how a simulated match plays.

Probabilities, durations and weights live here and nowhere else: a change to
how the game behaves is a change to this file. What an event *means* (its
points, its players, whether it ends a possession) is a rule, not a tunable,
and stays in `event_rules`. Measure any change here with `tests.season_sample`,
before and after: the simulator's behaviour is only visible in aggregate.
"""

# ---------------------------------------------------------------------------
# State machine
# ---------------------------------------------------------------------------

# State -> next state -> weight. A possession ends in a shot or a dead ball; a
# shot is rebounded, scores (the ball changes hands), or draws a foul.
GAME_STATES = {
    "possession": {
        "shot_attempt": 0.77,
        "dead_ball": 0.23
    },
    "shot_attempt": {
        "rebound": 0.43,
        "possession": 0.41,
        "dead_ball": 0.16
    },
    "rebound": {
        "possession": 1.0
    },
    "dead_ball": {
        "possession": 1.0
    }
}

# State -> next state -> the events that make that transition, weighted by
# `odds`. An event with `sub_events` is a category: one of its sub-events is
# drawn in its place, recursively.
TRANSITION_EVENTS = {
    "possession": {
        "dead_ball": [
            {
                "type": "traveling",
                "odds": 0.06
            },
            {
                "type": "carrying",
                "odds": 0.02
            },
            {
                "type": "double_dribble",
                "odds": 0.03
            },
            {
                "type": "bad_pass",
                "odds": 0.12
            },
            {
                "type": "steal",
                "odds": 0.33
            },
            {
                "type": "offensive_foul",
                "odds": 0.02
            },
            {
                "type": "blocking_foul",
                "odds": 0.12
            },
            {
                "type": "pushing_foul",
                "odds": 0.12
            },
            {
                "type": "reaching_foul",
                "odds": 0.07
            },
            {
                "type": "charging_foul",
                "odds": 0.02
            },
            {
                "type": "illegal_screen",
                "odds": 0.005
            },
            {
                "type": "technical_foul",
                "odds": 0.005
            }
        ]
    },
    "shot_attempt": {
        "rebound": [
            {
                "type": "2_point",
                "odds": 0.53,
                "sub_events": [
                    {
                        "type": "2_point_int",
                        "odds": 0.45,
                        "sub_events": [
                            {
                                "type": "missed_layup",
                                "odds": 0.4
                            },
                            {
                                "type": "missed_dunk",
                                "odds": 0.3
                            }
                        ]
                    },
                    {
                        "type": "2_point_ext",
                        "odds": 0.55,
                        "sub_events": [
                            {
                                "type": "missed_fadeaway",
                                "odds": 0.3
                            },
                            {
                                "type": "missed_pull_up_jump_shot",
                                "odds": 0.3
                            }
                        ]
                    }
                ]
            },
            {
                "type": "3_point",
                "odds": 0.47,
                "sub_events": [
                    {
                        "type": "missed_catch_and_shoot_three",
                        "odds": 0.4
                    },
                    {
                        "type": "missed_step_back_three",
                        "odds": 0.3
                    }
                ]
            }
        ],
        "possession": [
            {
                "type": "2_point",
                "odds": 0.74,
                "sub_events": [
                    {
                        "type": "2_point_int",
                        "odds": 0.72,
                        "sub_events": [
                            {
                                "type": "made_layup",
                                "odds": 0.4
                            },
                            {
                                "type": "made_dunk",
                                "odds": 0.3
                            },
                            {
                                "type": "blocked_shot",
                                "odds": 0.22
                            }
                        ]
                    },
                    {
                        "type": "2_point_ext",
                        "odds": 0.28,
                        "sub_events": [
                            {
                                "type": "made_fadeaway",
                                "odds": 0.3
                            },
                            {
                                "type": "made_pull_up_jump_shot",
                                "odds": 0.3
                            }
                        ]
                    }
                ]
            },
            {
                "type": "3_point",
                "odds": 0.26,
                "sub_events": [
                    {
                        "type": "made_catch_and_shoot_three",
                        "odds": 0.4
                    },
                    {
                        "type": "made_step_back_three",
                        "odds": 0.3
                    }
                ]
            }
        ],
        "dead_ball": [
            {
                "type": "3_point_shooting_foul",
                "odds": 0.143
            },
            {
                "type": "2_point_ext_shooting_foul",
                "odds": 0.286
            },
            {
                "type": "2_point_int_shooting_foul",
                "odds": 0.286
            },
            {
                "type": "3_point_and_1",
                "odds": 0.071
            },
            {
                "type": "2_point_ext_and_1",
                "odds": 0.143
            },
            {
                "type": "2_point_int_and_1",
                "odds": 0.071
            }
        ]
    },
    "rebound": {
        "possession": [
            {
                "type": "offensive_rebound",
                "odds": 0.28
            },
            {
                "type": "defensive_rebound",
                "odds": 0.72
            }
        ]
    },
    "dead_ball": {
        "possession": [
            {
                "type": "inbound",
                "odds": 1.0
            }
        ]
    }
}

# ---------------------------------------------------------------------------
# Outcomes the state machine does not draw
# ---------------------------------------------------------------------------

# Chance that each free throw goes in.
FREE_THROW_PCT = 0.75

# Chance that a blocked shot ends with the defence holding the ball.
BLOCK_TURNOVER_ODDS = 0.5

# Chance that a made field goal is assisted, when a teammate is on court.
ASSIST_RATE = 0.6

# A blocked shot's category, drawn with these weights: most blocks are on
# shots at the rim, few on jump shots.
BLOCKED_SHOT_CATEGORY_WEIGHTS = {
    "two_int": 0.7,
    "two_ext": 0.2,
    "three": 0.1,
}

# How far behind the three-point line, in metres, a three is taken at most.
THREE_POINT_DEPTH = 0.8

# ---------------------------------------------------------------------------
# Game clock, in whole seconds per state entered
# ---------------------------------------------------------------------------

# A possession on a full shot clock.
POSSESSION_SECONDS = (10, 15)
# With less on the shot clock, the offence plays to it and keeps this many
# seconds for the shot attempt that follows.
SHOT_CLOCK_RESERVE = 6
# The shot attempt, then the rebound.
SHOT_SECONDS = (2, 5)
REBOUND_SECONDS = (1, 3)

# ---------------------------------------------------------------------------
# Who takes part
# ---------------------------------------------------------------------------

# Action -> position -> relative weight of a player in that position. 1.0 is
# the neutral share. Shot actions use the categories of event_rules
# ("three", "two_int", "two_ext").
POSITION_WEIGHTS: dict[str, dict[str, float]] = {
    "three":    {"PG": 1.3, "SG": 1.5, "SF": 1.1, "PF": 0.6, "C": 0.2},
    "two_int":  {"PG": 0.8, "SG": 0.8, "SF": 1.0, "PF": 1.3, "C": 1.6},
    "two_ext":  {"PG": 1.0, "SG": 1.1, "SF": 1.1, "PF": 1.0, "C": 0.8},
    "assist":   {"PG": 2.5, "SG": 1.3, "SF": 1.0, "PF": 0.7, "C": 0.5},
    "rebound":  {"PG": 0.5, "SG": 0.6, "SF": 1.0, "PF": 1.5, "C": 2.0},
    "block":    {"PG": 0.2, "SG": 0.4, "SF": 0.8, "PF": 1.5, "C": 2.5},
    "steal":    {"PG": 1.6, "SG": 1.4, "SF": 1.0, "PF": 0.7, "C": 0.4},
    "turnover": {"PG": 1.5, "SG": 1.2, "SF": 1.0, "PF": 0.8, "C": 0.7},
    "foul":     {"PG": 0.8, "SG": 0.9, "SF": 1.0, "PF": 1.2, "C": 1.3},
}

# The range a player's level is drawn from; it scales their share of every
# action but fouls.
PLAYER_LEVEL_RANGE = (0.7, 1.3)
