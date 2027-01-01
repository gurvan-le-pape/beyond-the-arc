"""What the play gives on average, which no single match shows: 300 matches, always the same.

    PYTHONPATH=src python -m tests.season_sample --write
"""

import sys
from collections import Counter
from pathlib import Path
from random import Random

from tests.sample import figures, matches

from engine.match.starts import missing_side
from engine.shared.players import POSITIONS
from engine.shared.settings import FORFEIT_ODDS

REPORT = Path(__file__).with_name("season_sample.txt")

MATCHES = 300
FORFEITS_DRAWN = 100_000
BY_POSITION = (
    "points", "three_points_attempted", "two_points_int_attempted", "assists",
    "rebounds_offensive", "rebounds_defensive", "steals", "blocks", "turnovers", "fouls",
)


def render() -> str:
    kinds, totals, players = Counter(), Counter(), Counter()
    by_position = {position: Counter() for position in POSITIONS}
    for played in matches(MATCHES, Random(1)):
        kinds.update(one.kind for one in played.plays)
        for player, of in figures(played.plays).items():
            totals.update(of)
            players[player.position] += 1
            by_position[player.position].update(of)

    teams = 2 * MATCHES
    lines = [f"{name:28} {count / teams:6.2f}" for name, count in sorted(totals.items())]
    lines.append("")
    lines += [f"{kind:28} {count / teams:6.2f}" for kind, count in kinds.most_common(20)]
    lines += ["", "per player and game " + "".join(f"{position:>7}" for position in POSITIONS)]
    for name in BY_POSITION:
        averages = (by_position[position][name] / players[position] for position in POSITIONS)
        lines.append(f"{name:28}" + "".join(f"{average:7.2f}" for average in averages))
    lines += ["", "forfeit rate            drawn    odds"]
    chance = Random(1)
    for level, odds in FORFEIT_ODDS.items():
        drawn = sum(missing_side(level, chance) is not None for _ in range(FORFEITS_DRAWN))
        lines.append(f"{level:20} {drawn / FORFEITS_DRAWN:8.4f} {odds:7.4f}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    report = render()
    if sys.argv[1:] == ["--write"]:
        REPORT.write_text(report)
    print(report, end="")
