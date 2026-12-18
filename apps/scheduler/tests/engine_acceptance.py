"""
The statistical acceptance criterion for a new match engine (ADR 0008, *Proof*).

A new engine draws its randomness differently, so it cannot reproduce the
season sample byte for byte; it must instead play basketball that is
statistically equivalent to the engine it replaces. This module measures that.

The reference is the current simulator, captured once in a committed file,
tests/engine_baseline.json, so it outlives the code that produced it. An
engine passes when, against that baseline:

- every per-team, per-game box-score average is equivalent within
  max(5% of the baseline mean, 0.15), by a two one-sided test (TOST) at 95%;
- its overtime rate is within 1.5 percentage points of the baseline's;
- its distributions of total points and of winning margin per match are not
  different by a two-sample Kolmogorov-Smirnov test at p >= 0.01.

Both tests use their large-sample forms, which hold at the 2,000 matches each
side plays. New event types are not part of the box score, so they are outside
the criterion.

The margin is 5%, not the 3% ADR 0008 first named. The ADR has the criterion
calibrated by running the current simulator against itself, and at 3% that
failed 2 of 21 runs (three_points_made, whose per-game spread is wide for its
mean): a gate that fails one honest run in ten. At 5% it failed 0 of 40. The
other fix, 3% over 10,000 matches, also failed 0 of 10, but costs 30 s per
sample and makes the KS tests reject shifts nobody would see in a match.

From this directory:

    python -m tests.engine_acceptance              # current simulator vs the baseline
    python -m tests.engine_acceptance --calibrate  # 20 fresh seeds vs the baseline
    python -m tests.engine_acceptance --write      # recapture the baseline
"""

import json
import math
import random
import statistics
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from generation.match_generator import STAT_COLUMNS
from tests.season_sample import STARTS_AT, build_generator, roster

MATCHES = 2_000
BASELINE_SEED = 1
BASELINE_PATH = Path(__file__).with_name("engine_baseline.json")

RELATIVE_MARGIN = 0.05
ABSOLUTE_MARGIN = 0.15
TOST_ALPHA = 0.05
OVERTIME_MARGIN = 0.015
KS_MIN_P = 0.01

ROSTER_SIZE = 12


@dataclass
class PlayedMatch:
    """What the criterion reads from one match: each side's box score lines and its score."""

    home_lines: list[dict[str, int]]
    away_lines: list[dict[str, int]]
    home_score: int
    away_score: int
    overtime: bool


# Plays one match between two rosters. The criterion knows nothing else about an engine.
Engine = Callable[[list, list], PlayedMatch]


def current_engine() -> Engine:
    """The simulator in this repository, as the criterion sees an engine."""
    generator = build_generator()

    def play(home, away) -> PlayedMatch:
        result = generator.simulate(home, away, STARTS_AT)
        home_ids = {player.id for player in home}
        lines = result.box_score
        return PlayedMatch(
            home_lines=[line for pid, line in lines.items() if int(pid) in home_ids],
            away_lines=[
                line for pid, line in lines.items() if int(pid) not in home_ids
            ],
            home_score=result.home_score,
            away_score=result.away_score,
            overtime=result.overtime,
        )

    return play


def play_sample(engine: Engine, matches: int, seed: int) -> dict:
    """
    Play `matches` matches and keep what the criterion compares: every team's
    total of each counter per game, each match's total points and margin, and
    the overtime count.
    """
    random.seed(seed)
    team_games: dict[str, list[int]] = {column: [] for column in STAT_COLUMNS}
    totals, margins, overtimes = [], [], 0
    for index in range(matches):
        base = index * 100
        played = engine(roster(base), roster(base + ROSTER_SIZE))
        for lines in (played.home_lines, played.away_lines):
            for column in STAT_COLUMNS:
                team_games[column].append(sum(line[column] for line in lines))
        totals.append(played.home_score + played.away_score)
        margins.append(abs(played.home_score - played.away_score))
        overtimes += played.overtime
    return {
        "matches": matches,
        "team_games": {
            column: {
                "mean": statistics.fmean(values),
                "sd": statistics.stdev(values),
                "n": len(values),
            }
            for column, values in team_games.items()
        },
        "overtime_rate": overtimes / matches,
        "total_points": totals,
        "margins": margins,
    }


# ---------------------------------------------------------------------------
# The tests
# ---------------------------------------------------------------------------


def _normal_cdf(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def tost_p(baseline: dict, candidate: dict, margin: float) -> float:
    """
    The TOST p-value that the two means differ by less than `margin`: the larger
    of the two one-sided p-values, by the normal approximation (Welch's
    standard error). Below the alpha, the means are equivalent.
    """
    difference = candidate["mean"] - baseline["mean"]
    error = math.sqrt(
        baseline["sd"] ** 2 / baseline["n"] + candidate["sd"] ** 2 / candidate["n"]
    )
    if error == 0:
        return 0.0 if abs(difference) < margin else 1.0
    p_lower = 1 - _normal_cdf((difference + margin) / error)
    p_upper = _normal_cdf((difference - margin) / error)
    return max(p_lower, p_upper)


def ks_p(first: list[int], second: list[int]) -> float:
    """
    The two-sample Kolmogorov-Smirnov p-value, by the asymptotic Kolmogorov
    distribution with Stephens' small-sample correction.
    """
    a, b = sorted(first), sorted(second)
    n, m = len(a), len(b)
    i = j = 0
    statistic = 0.0
    while i < n and j < m:
        value = min(a[i], b[j])
        while i < n and a[i] == value:
            i += 1
        while j < m and b[j] == value:
            j += 1
        statistic = max(statistic, abs(i / n - j / m))
    effective = math.sqrt(n * m / (n + m))
    x = (effective + 0.12 + 0.11 / effective) * statistic
    if x < 0.2:  # The series below converges slowly there, to 1.
        return 1.0
    p = 2 * sum((-1) ** (k - 1) * math.exp(-2 * k * k * x * x) for k in range(1, 101))
    return min(1.0, max(0.0, p))


@dataclass
class Check:
    name: str
    passed: bool
    detail: str


def evaluate(baseline: dict, candidate: dict) -> list[Check]:
    """Every check of the criterion, passed or not."""
    checks = []
    for column in STAT_COLUMNS:
        before, after = baseline["team_games"][column], candidate["team_games"][column]
        margin = max(RELATIVE_MARGIN * before["mean"], ABSOLUTE_MARGIN)
        p = tost_p(before, after, margin)
        checks.append(
            Check(
                column,
                p < TOST_ALPHA,
                f"{before['mean']:7.2f} -> {after['mean']:7.2f}  margin {margin:5.2f}  TOST p {p:.4f}",
            )
        )
    difference = candidate["overtime_rate"] - baseline["overtime_rate"]
    checks.append(
        Check(
            "overtime_rate",
            abs(difference) <= OVERTIME_MARGIN,
            f"{baseline['overtime_rate']:7.4f} -> {candidate['overtime_rate']:7.4f}  margin {OVERTIME_MARGIN}",
        )
    )
    for key in ("total_points", "margins"):
        p = ks_p(baseline[key], candidate[key])
        checks.append(Check(key, p >= KS_MIN_P, f"KS p {p:.4f}"))
    return checks


def load_baseline() -> dict:
    return json.loads(BASELINE_PATH.read_text())


def render(checks: list[Check]) -> str:
    return "\n".join(
        f"{'ok  ' if c.passed else 'FAIL'} {c.name:26} {c.detail}" for c in checks
    )


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--write"]:
        sample = play_sample(current_engine(), MATCHES, BASELINE_SEED)
        BASELINE_PATH.write_text(json.dumps(sample, indent=1) + "\n")
        print(f"Wrote {BASELINE_PATH.name}: {MATCHES} matches, seed {BASELINE_SEED}.")
    elif args == ["--calibrate"]:
        baseline = load_baseline()
        failures = 0
        for seed in range(100, 120):
            failed = [
                c.name
                for c in evaluate(
                    baseline, play_sample(current_engine(), MATCHES, seed)
                )
                if not c.passed
            ]
            failures += bool(failed)
            print(
                f"seed {seed}: {'pass' if not failed else 'FAIL ' + ', '.join(failed)}"
            )
        print(f"{failures} of 20 runs failed.")
    else:
        print(
            render(evaluate(load_baseline(), play_sample(current_engine(), MATCHES, 2)))
        )
