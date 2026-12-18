"""
MatchGenerator

Simulates and persists a single match that has reached its starts_at time.
Called by the Scheduler for each due match.

Steps:
  1. Draw whether one of the teams forfeits, and if so record only that
  2. Load players for both teams
  3. Run MatchSimulator, whose coaches make the substitutions as it plays
  4. Persist all results: score, period scores and box score (per-player
     stats and playtime), the last two derived from the events, then the
     events themselves
     (including substitutions and their players)
"""

import logging
import random
from dataclasses import dataclass
from datetime import datetime

from config import FORFEIT_ODDS, FORFEIT_SCORE
from db.repositories import match_repository, team_repository
from db.repositories.match_repository import ScheduledMatch
from event_rules import (
    BALL_HANDLER_TURNOVERS,
    MADE_SHOTS,
    MISSED_SHOTS,
    OFFENSIVE_FOULS,
    SHOT_CATEGORY_STAT_PREFIX,
    points_scored,
)
from records import Event, Player, SimulationResult
from simulation.match_simulator import GAME_DURATION, MatchSimulator

logger = logging.getLogger(__name__)


@dataclass
class SimulatedMatch:
    """
    One simulated match, ready to persist. `box_score` is compute_box_score's
    shape, `period_scores` compute_period_scores'.
    """

    events: list[Event]
    home_score: int
    away_score: int
    overtime: bool
    box_score: dict[str, dict]
    period_scores: tuple[list[int], list[int]]


def draw_forfeit(level: str, rng: random.Random | None = None) -> str | None:
    """
    Whether a match at this level is forfeited, and by which side: "home",
    "away", or None when it is played. Each side is as likely to forfeit as the
    other. Fails on a level FORFEIT_ODDS does not name.
    """
    rng = rng or random
    if rng.random() >= FORFEIT_ODDS[level]:
        return None
    return rng.choice(("home", "away"))


class MatchGenerator:
    def __init__(self, simulator: MatchSimulator) -> None:
        self.simulator = simulator

    def generate(self, cursor, match: ScheduledMatch) -> None:
        """
        Simulate and persist a single match.
        Must be called within an open transaction — caller commits.
        """
        forfeiter = draw_forfeit(match.level)
        if forfeiter:
            self._record_forfeit(cursor, match, forfeiter)
            return

        home_players = team_repository.fetch_players_for_team(cursor, match.home_team_id)
        away_players = team_repository.fetch_players_for_team(cursor, match.away_team_id)

        result = self.simulate(home_players, away_players, match.starts_at)

        match_repository.update_match_result(
            cursor,
            match.id,
            result.home_score,
            result.away_score,
            result.overtime,
            forfeit=False,
            box_score=result.box_score,
            period_scores=result.period_scores,
        )
        match_repository.insert_match_events_bulk(
            cursor, match.id, result.events, {"home": match.home_team_id, "away": match.away_team_id}
        )

        logger.info("Match %s: generated (%s–%s).", match.id, result.home_score, result.away_score)

    @staticmethod
    def _record_forfeit(cursor, match: ScheduledMatch, forfeiter: str) -> None:
        """
        A forfeited match is not played: FORFEIT_SCORE to 0 for the side that
        showed up, no events, no periods, and a box score with no lines.
        """
        home_score, away_score = (0, FORFEIT_SCORE) if forfeiter == "home" else (FORFEIT_SCORE, 0)
        match_repository.update_match_result(
            cursor,
            match.id,
            home_score,
            away_score,
            overtime=False,
            forfeit=True,
            box_score={},
            period_scores=([], []),
        )
        logger.info("Match %s: forfeited by the %s team (%s–%s).", match.id, forfeiter, home_score, away_score)

    def simulate(
        self,
        home_players: list[Player],
        away_players: list[Player],
        starts_at: datetime,
    ) -> SimulatedMatch:
        """
        Simulate one match without touching the database: events, final score,
        and the box score derived from those events and the players' stints.
        """
        played = self.simulator.simulate_match(home_players, away_players, starts_at)
        return summarize(played, {player.id for player in home_players})


def summarize(played: SimulationResult, home_ids: set[int]) -> SimulatedMatch:
    """A finished match's result, ready to persist: its box score and period scores derived from its events."""
    home_playtimes = {pid: stints for pid, stints in played.playtimes.items() if pid in home_ids}
    away_playtimes = {pid: stints for pid, stints in played.playtimes.items() if pid not in home_ids}
    return SimulatedMatch(
        events=played.events,
        home_score=played.home_score,
        away_score=played.away_score,
        overtime=played.final_buzzer > GAME_DURATION,
        box_score=compute_box_score(home_playtimes, away_playtimes, played.events),
        period_scores=compute_period_scores(home_ids, played.events),
    )


# ------------------------------------------------------------------
# Stats aggregation
# ------------------------------------------------------------------

# The counters of a player's box-score entry, beside its `playtime_intervals`.
# The API reads the same names (common/utils/box-score.mapper.ts).
STAT_COLUMNS = (
    "points", "fouls",
    "three_points_made", "three_points_attempted",
    "two_points_int_made", "two_points_int_attempted",
    "two_points_ext_made", "two_points_ext_attempted",
    "free_throws_made", "free_throws_attempted",
    "assists", "turnovers",
    "rebounds_offensive", "rebounds_defensive",
    "steals", "blocks",
)


def _tally_shooter(stats: dict[str, int], event: Event) -> None:
    event_type = event.event_type
    if event_type in MADE_SHOTS:
        category, shot_points = MADE_SHOTS[event_type]
        prefix = SHOT_CATEGORY_STAT_PREFIX[category]
        stats["points"] += shot_points
        stats[f"{prefix}_made"] += 1
        stats[f"{prefix}_attempted"] += 1
    elif event_type in MISSED_SHOTS:
        prefix = SHOT_CATEGORY_STAT_PREFIX[MISSED_SHOTS[event_type]]
        stats[f"{prefix}_attempted"] += 1
    elif event_type == "free_throw_made":
        stats["points"] += 1
        stats["free_throws_made"] += 1
        stats["free_throws_attempted"] += 1
    elif event_type == "free_throw_missed":
        stats["free_throws_attempted"] += 1
    elif event_type in BALL_HANDLER_TURNOVERS:
        stats["turnovers"] += 1


def _tally_rebounder(stats: dict[str, int], event: Event) -> None:
    event_type = event.event_type
    if event_type == "offensive_rebound":
        stats["rebounds_offensive"] += 1
    elif event_type == "defensive_rebound":
        stats["rebounds_defensive"] += 1


def _tally_fouler(stats: dict[str, int], event: Event) -> None:
    stats["fouls"] += 1
    if event.event_type in OFFENSIVE_FOULS:
        stats["turnovers"] += 1


def _tally_victim(stats: dict[str, int], event: Event) -> None:
    # The victim of a steal lost the ball; the victim of a foul did not.
    if event.event_type == "steal":
        stats["turnovers"] += 1


def _tally_blocked(stats: dict[str, int], event: Event) -> None:
    # A blocked shot is a missed attempt in its own category, which only the
    # event's shot_category says: the type is the same for every category.
    prefix = SHOT_CATEGORY_STAT_PREFIX[event.shot_category]
    stats[f"{prefix}_attempted"] += 1


def _count(column: str):
    def tally(stats: dict[str, int], _event: Event) -> None:
        stats[column] += 1
    return tally


# What each role in an event adds to that player's stat line. A role missing
# here (winner, the substitution roles) adds nothing, but still gives the
# player a row.
_ROLE_TALLIES = {
    "shooter": _tally_shooter,
    "fouler": _tally_fouler,
    "rebounder": _tally_rebounder,
    "stealer": _count("steals"),
    "assister": _count("assists"),
    "victim": _tally_victim,
    "blocked": _tally_blocked,
    "blocker": _count("blocks"),
}


def compute_box_score(
    home_playtimes: dict,
    away_playtimes: dict,
    match_events: list[Event],
) -> dict[str, dict]:
    """
    Aggregate the match events into the box score: one entry per player named
    by an event, keyed by player id as a string (a JSON object's keys are
    strings), holding the STAT_COLUMNS counters and the player's
    `playtime_intervals` as [start, end] second pairs.
    """
    all_playtimes = {**home_playtimes, **away_playtimes}
    stats: dict[int, dict[str, int]] = {}

    for event in match_events:
        for role, player_id in event.player_roles.items():
            if player_id is None:
                continue
            player_stats = stats.setdefault(player_id, dict.fromkeys(STAT_COLUMNS, 0))
            tally = _ROLE_TALLIES.get(role)
            if tally:
                tally(player_stats, event)

    return {
        str(player_id): {
            **player_stats,
            "playtime_intervals": [list(interval) for interval in all_playtimes.get(player_id, [])],
        }
        for player_id, player_stats in stats.items()
    }


def compute_period_scores(home_ids: set[int], match_events: list[Event]) -> tuple[list[int], list[int]]:
    """
    Each period's points per side, home then away, one entry per period in
    order: Q1–Q4, then each overtime. A period ends on its `quarter_end`, so
    `match_events` must be in match order. A point goes to its shooter's side:
    home if the shooter is in `home_ids`, away otherwise.
    """
    home: list[int] = []
    away: list[int] = []
    period = {"home": 0, "away": 0}
    for event in match_events:
        if event.event_type == "quarter_end":
            home.append(period["home"])
            away.append(period["away"])
            period = {"home": 0, "away": 0}
            continue
        points = points_scored(event.event_type)
        if points:
            side = "home" if event.player_roles.get("shooter") in home_ids else "away"
            period[side] += points
    return home, away
