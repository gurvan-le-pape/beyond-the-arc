"""
Simulates a sample of matches with no database and reports per-team averages.

The simulator is random by design, so its behaviour is only observable in
aggregate. This is the measuring instrument for that: a seeded run of many
matches between two synthetic 12-player rosters, reduced to the per-team,
per-game figures a box score would show.
"""

import math
import random
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from config import FORFEIT_ODDS
from generation.match_generator import (
    STAT_COLUMNS,
    SimulatedMatch,
    draw_forfeit,
    summarize,
)
from records import Player
from simulation.match_simulator import LiveMatch

ROSTER_SIZE = 12


@dataclass
class SampleReport:
    matches: int
    per_team_game: dict[str, float]
    events_per_team_game: dict[str, float]
    # Position -> stat -> average per player and game, for players who played.
    per_position_player_game: dict[str, dict[str, float]]


def play_match(home: list[Player], away: list[Player], starts_at: datetime) -> SimulatedMatch:
    """A match played to its final whistle in one call, as the engine plays an overdue one."""
    match = LiveMatch(home, away, starts_at)
    match.advance(math.inf)
    return summarize(match.result(), {player.id for player in home})


# Two of each position, then a spare guard and forward: a balanced 12.
ROSTER_POSITIONS = ("PG", "SG", "SF", "PF", "C") * 2 + ("SG", "SF")


# Every sample match tips off at the same Saturday-evening time.
STARTS_AT = datetime(2026, 1, 10, 20, 0, tzinfo=UTC)


def roster(first_id: int) -> list[Player]:
    return [Player(first_id + i, position) for i, position in enumerate(ROSTER_POSITIONS)]


def simulate_sample(matches: int, seed: int) -> SampleReport:
    random.seed(seed)

    stat_totals: Counter[str] = Counter()
    event_totals: Counter[str] = Counter()
    position_totals: dict[str, Counter[str]] = {}
    position_games: Counter[str] = Counter()
    for index in range(matches):
        base = index * 100
        home, away = roster(base), roster(base + ROSTER_SIZE)
        positions = {player.id: player.position for player in home + away}
        result = play_match(home, away, STARTS_AT)
        for player_id, entry in result.box_score.items():
            position = positions[int(player_id)]
            position_games[position] += 1
            for column in STAT_COLUMNS:
                stat_totals[column] += entry[column]
                position_totals.setdefault(position, Counter())[column] += entry[column]
        event_totals.update(e.event_type for e in result.events)

    team_games = matches * 2
    return SampleReport(
        matches=matches,
        per_team_game={k: v / team_games for k, v in stat_totals.items()},
        events_per_team_game={k: v / team_games for k, v in event_totals.items()},
        per_position_player_game={
            position: {k: v / position_games[position] for k, v in totals.items()}
            for position, totals in position_totals.items()
        },
    )


def forfeit_rates(draws: int, seed: int) -> dict[str, float]:
    """The share of matches forfeited at each level, over `draws` draws each."""
    rng = random.Random(seed)
    return {
        level: sum(draw_forfeit(level, rng) is not None for _ in range(draws)) / draws
        for level in FORFEIT_ODDS
    }


# The committed report (tests/season_sample.txt) that test_season_sample holds
# the simulator to, so that a change to its behaviour shows as a diff in review.
REPORT_PATH = Path(__file__).with_name("season_sample.txt")


def render_report() -> str:
    """The seeded sample's report, as printed and as committed."""
    report = simulate_sample(matches=300, seed=1)
    lines = [f"{name:28} {value:6.2f}" for name, value in sorted(report.per_team_game.items())]
    lines.append("")
    events = sorted(report.events_per_team_game.items(), key=lambda kv: -kv[1])[:20]
    lines += [f"{name:28} {value:6.2f}" for name, value in events]
    lines.append("")
    shown = ("points", "three_points_attempted", "two_points_int_attempted", "assists",
             "rebounds_offensive", "rebounds_defensive", "steals", "blocks", "turnovers", "fouls")
    lines.append("per player and game " + "".join(f"{p:>7}" for p in ROSTER_POSITIONS[:5]))
    for name in shown:
        values = "".join(f"{report.per_position_player_game[p].get(name, 0):7.2f}" for p in ROSTER_POSITIONS[:5])
        lines.append(f"{name:28}{values}")
    lines.append("")
    lines.append("forfeit rate            drawn    odds")
    for level, rate in forfeit_rates(draws=100_000, seed=1).items():
        lines.append(f"{level:20} {rate:8.4f} {FORFEIT_ODDS[level]:7.4f}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    text = render_report()
    if sys.argv[1:] == ["--write"]:
        REPORT_PATH.write_text(text)
    print(text, end="")
