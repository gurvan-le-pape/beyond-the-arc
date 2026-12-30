"""A pool's final table, and the order of its level teams when a place decides who moves.

Both follow the worked examples in fixtures/ranking, which the API's table follows too.
"""

import hashlib
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from itertools import groupby, pairwise, permutations
from typing import NamedTuple

WIN, LOSS, FORFEITED = 2, 1, 0
FORFEIT_SCORES = {(20, 0), (0, 20)}


class Result(NamedTuple):
    home: int
    away: int
    home_score: int
    away_score: int
    status: str


@dataclass
class Row:
    """A team's line. Level teams share a rank."""

    team: int
    rank: int = 0
    points: int = 0
    won: int = 0
    lost: int = 0
    forfeited: int = 0
    scored: int = 0
    conceded: int = 0

    @property
    def difference(self) -> int:
        return self.scored - self.conceded


class Tie(NamedTuple):
    """How a tie was ended, as `seasons.tie_decisions` keeps it."""

    pool: int
    # The best first.
    teams: list[int]
    # What put each team before the next one.
    separated_by: list[str]
    # The teams of each draw, by number.
    draws: list[list[int]]


def final_table(teams: Iterable[int], results: Iterable[Result]) -> list[Row]:
    """The table of a pool whose every match is over, the best first.

    Within a shared rank the teams are listed by number, which decides nothing:
    `separate` does.
    """
    teams, results = sorted(teams), list(results)
    _refuse_unless_over(teams, results)
    return _table(teams, results)


def separate(
    table: list[Row],
    results: Iterable[Result],
    rank: int,
    *,
    rules_version: int,
    season: int,
    pool: int,
) -> Tie:
    """The order of all the teams that share `rank`, for who goes up or down.

    Wins, then difference, in the matches between them; then points scored in all; then a
    draw. The first two are worked out once, over every team of the rank, and never again
    among those they leave equal. `season` is the one just closed, `rules_version` that of
    the season being made.
    """
    results = list(results)
    _refuse_unless_over([row.team for row in table], results)
    level = {row.team: row for row in table if row.rank == rank}
    if len(level) < 2:
        raise ValueError(f"No tie at rank {rank} of pool {pool}.")
    between = _table(level, [r for r in results if r.home in level and r.away in level])
    figures = {
        row.team: {
            "wins_between": row.won,
            "difference_between": row.difference,
            "points_scored": level[row.team].scored,
        }
        for row in between
    }

    def by_figures(team: int) -> list[int]:
        return [-figure for figure in figures[team].values()]

    order, draws = [], []
    for _, equals in groupby(sorted(level, key=by_figures), by_figures):
        entrants = sorted(equals)
        if len(entrants) > 1:
            draws.append(entrants)
            entrants = _draw(entrants, f"{rules_version}|{season}|{pool}")
        order += entrants
    separated_by = [
        next((name for name in figures[a] if figures[a][name] != figures[b][name]), "draw")
        for a, b in pairwise(order)
    ]
    return Tie(pool, order, separated_by, draws)


def _draw(entrants: list[int], occasion: str) -> list[int]:
    """An order anyone can work out again, in which a team's number gives no advantage."""
    names = ",".join(map(str, entrants))
    places = {
        hashlib.sha256(f"{occasion}|{names}|{team}".encode()).hexdigest(): team
        for team in entrants
    }
    if len(places) < len(entrants):
        raise RuntimeError(f"Two teams drew the same place: {occasion}|{names}.")
    return [places[place] for place in sorted(places)]


def _table(teams: Iterable[int], results: Iterable[Result]) -> list[Row]:
    rows = {team: Row(team) for team in teams}
    for result in results:
        _count(rows[result.home], result.home_score, result.away_score, result.status)
        _count(rows[result.away], result.away_score, result.home_score, result.status)
    table = sorted(rows.values(), key=lambda row: (-row.points, -row.difference, row.team))
    for place, row in enumerate(table, start=1):
        above = table[place - 2] if place > 1 else None
        level = above and (above.points, above.difference) == (row.points, row.difference)
        row.rank = above.rank if level else place
    return table


def _count(row: Row, scored: int, conceded: int, status: str) -> None:
    row.scored += scored
    row.conceded += conceded
    if scored > conceded:
        row.won += 1
        row.points += WIN
    elif status == "forfeit":
        row.forfeited += 1
        row.points += FORFEITED
    else:
        row.lost += 1
        row.points += LOSS


def _refuse_unless_over(teams: list[int], results: list[Result]) -> None:
    """Every team at home to every other once, each match with a score that can be."""
    played = Counter((result.home, result.away) for result in results)
    expected = Counter(permutations(teams, 2))
    faults = [f"{home}-{away} is missing" for home, away in (expected - played).elements()]
    faults += [f"{home}-{away} is one too many" for home, away in (played - expected).elements()]
    faults += [f"{r.home}-{r.away} has no valid result: {r}" for r in results if not is_valid(r)]
    if faults:
        raise ValueError(f"This pool is not over: {'; '.join(faults)}.")


def is_valid(result: Result) -> bool:
    """Whether a match can be over with this score."""
    scores = (result.home_score, result.away_score)
    if result.status == "forfeit":
        return scores in FORFEIT_SCORES
    if result.status != "finished" or None in scores:
        return False
    return min(scores) >= 0 and scores[0] != scores[1]
