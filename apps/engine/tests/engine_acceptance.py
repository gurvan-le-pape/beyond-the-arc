"""Is it still the same basketball? By hand, when the play changes (docs/adr/0008).

`engine_baseline.json` holds 2,000 matches of the play as it was last accepted. Against them,
2,000 matches of the play as it is pass when:

- each average of a team's figures is within 5%, or 0.15, by two one-sided tests at 95%;
- overtimes are within 1.5 in a hundred;
- the total points and the margins of the matches are spread alike, by a two-sample
  Kolmogorov-Smirnov test at p >= 0.01.

    PYTHONPATH=src python -m tests.engine_acceptance 2 100 101 102

Each number is the seed of a run. A rule that is meant to move a figure makes its line fail:
what is expected is written down before the run. Once the new averages are accepted, they become
the ones to compare with:

    PYTHONPATH=src python -m tests.engine_acceptance --write 1000
"""

import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from random import Random
from statistics import fmean, stdev
from typing import NamedTuple

from tests.sample import COLUMNS, figures, matches

BASELINE = Path(__file__).with_name("engine_baseline.json")
MATCHES = 2_000


class Check(NamedTuple):
    name: str
    passed: bool
    detail: str


def measure(seed: int) -> dict:
    teams = {column: [] for column in COLUMNS}
    totals, margins, overtimes = [], [], 0
    for played in matches(MATCHES, Random(seed)):
        of = figures(played.plays)
        for side in (played.home, played.away):
            for column, values in teams.items():
                values.append(sum(of[player][column] for player in side if player in of))
        home, away = played.score
        totals.append(home + away)
        margins.append(abs(home - away))
        overtimes += played.periods > 4
    return {
        "team_games": {
            column: {"mean": fmean(values), "sd": stdev(values), "n": len(values)}
            for column, values in teams.items()
        },
        "overtime_rate": overtimes / MATCHES,
        "total_points": totals,
        "margins": margins,
    }


def compare(before: dict, after: dict) -> list[Check]:
    checks = []
    for column, was in before["team_games"].items():
        now = after["team_games"][column]
        p = not_within_p(was, now, max(0.05 * was["mean"], 0.15))
        change = f"{was['mean']:6.2f} to {now['mean']:6.2f}, p {p:.4f}"
        checks.append(Check(column, p < 0.05, change))
    was, now = before["overtime_rate"], after["overtime_rate"]
    checks.append(Check("overtime_rate", abs(now - was) <= 0.015, f"{was:6.4f} to {now:6.4f}"))
    for name in ("total_points", "margins"):
        p = alike_p(before[name], after[name])
        (mean, sd), (new_mean, new_sd) = (
            (fmean(of[name]), stdev(of[name])) for of in (before, after)
        )
        change = f"{mean:6.2f} to {new_mean:6.2f}, spread {sd:5.2f} to {new_sd:5.2f}, p {p:.4f}"
        checks.append(Check(name, p >= 0.01, change))
    return checks


def not_within_p(was: dict, now: dict, margin: float) -> float:
    """How likely such a pair of averages is if the real ones differ by the margin or more."""
    error = math.sqrt(was["sd"] ** 2 / was["n"] + now["sd"] ** 2 / now["n"])
    return 0.5 * math.erfc((margin - abs(now["mean"] - was["mean"])) / error / math.sqrt(2))


def alike_p(first: list[int], second: list[int]) -> float:
    """How likely such a gap is between two samples of the same spread of values, by
    Kolmogorov's distribution with Stephens' correction."""
    gap = max(
        abs(sum(x <= value for x in first) / len(first) - sum(x <= value for x in second) / len(second))
        for value in {*first, *second}
    )
    root = math.sqrt(len(first) * len(second) / (len(first) + len(second)))
    x = (root + 0.12 + 0.11 / root) * gap
    if x < 0.2:
        return 1.0
    return 2 * sum((-1) ** (k - 1) * math.exp(-2 * k * k * x * x) for k in range(1, 101))


if __name__ == "__main__":
    if sys.argv[1] == "--write":
        measured = {"matches": MATCHES, **measure(int(sys.argv[2]))}
        BASELINE.write_text(json.dumps(measured, indent=1) + "\n")
        sys.exit()
    seeds = [int(seed) for seed in sys.argv[1:]]
    baseline = json.loads(BASELINE.read_text())
    with ProcessPoolExecutor() as pool:
        for seed, measured in zip(seeds, pool.map(measure, seeds), strict=True):
            print(f"seed {seed}")
            for check in compare(baseline, measured):
                print(f"  {'ok  ' if check.passed else 'FAIL'} {check.name:25} {check.detail}")
