"""The table and the order of level teams, against the examples the API's tests read too."""

import json
from collections import Counter
from dataclasses import asdict
from itertools import permutations
from pathlib import Path

import pytest

from engine.shared import ranking
from engine.shared.ranking import Result, final_table, separate

EXAMPLES = Path(__file__).parents[3] / "fixtures" / "ranking"


def example(name):
    return json.loads((EXAMPLES / f"{name}.json").read_text())


def results_of(pool):
    return [Result(**match) for match in pool["matches"]]


def teams_of(pool):
    return [row["team"] for row in pool["table"]]


def separated(pool, teams, results, rank):
    occasion = {key: pool[key] for key in ("rules_version", "season", "pool")}
    return separate(final_table(teams, results), results, rank, **occasion)


@pytest.mark.parametrize("reverse", [False, True], ids=["forwards", "reversed"])
@pytest.mark.parametrize("name", sorted(path.stem for path in EXAMPLES.glob("*.json")))
def test_the_worked_examples(name, reverse):
    pool = example(name)
    teams, results = teams_of(pool), results_of(pool)
    if reverse:
        teams, results = teams[::-1], results[::-1]

    assert [asdict(row) for row in final_table(teams, results)] == pool["table"]
    ranks = Counter(row["rank"] for row in pool["table"])
    assert [tie["rank"] for tie in pool["ties"]] == [r for r, teams in ranks.items() if teams > 1]
    for tie in pool["ties"]:
        assert separated(pool, teams, results, tie["rank"])._asdict() | {"rank": tie["rank"]} == tie


def test_every_criterion_has_an_example():
    ties = [tie for path in EXAMPLES.glob("*.json") for tie in example(path.stem)["ties"]]

    assert {criterion for tie in ties for criterion in tie["separated_by"]} == {
        "wins_between", "difference_between", "points_scored", "draw",
    }


def test_a_draw_favours_no_number():
    teams, draws = [9871, 9874, 9880], 6000
    results = [Result(home, away, 80, 79, "finished") for home, away in permutations(teams, 2)]
    table = final_table(teams, results)
    orders = Counter(
        tuple(separate(table, results, 1, rules_version=1, season=2027, pool=pool).teams)
        for pool in range(1, draws + 1)
    )

    # 1,000 for each of the six orders, give or take four standard deviations.
    assert set(orders) == set(permutations(teams))
    assert all(abs(count - draws / 6) < 116 for count in orders.values())


def test_two_equal_results_of_a_draw_stop_it(monkeypatch):
    class SameForAll:
        def __init__(self, text):
            pass

        def hexdigest(self):
            return "0"

    monkeypatch.setattr(ranking.hashlib, "sha256", SameForAll)
    pool = example("draw")
    teams, results = teams_of(pool), results_of(pool)

    with pytest.raises(RuntimeError, match="drew the same place"):
        separated(pool, teams, results, 1)


def test_a_rank_that_one_team_holds_is_no_tie():
    pool = example("wins-between")
    teams, results = teams_of(pool), results_of(pool)

    with pytest.raises(ValueError, match="No tie at rank 1 of pool 401"):
        separated(pool, teams, results, 1)


def test_a_tie_is_not_ended_on_results_already_used_up():
    pool = example("difference-between")
    results = iter(results_of(pool))
    table = final_table(teams_of(pool), results)

    with pytest.raises(ValueError, match="22-11 is missing"):
        separate(table, results, 1, rules_version=1, season=2027, pool=403)


def without_the_first(results):
    return results[1:]


def with_the_first_twice(results):
    return [*results, results[0]]


def with_the_first_twice_and_the_last_missing(results):
    return [*results[:-1], results[0]]


def with_a_stranger(results):
    return [*results, Result(11, 99, 70, 60, "finished")]


@pytest.mark.parametrize(
    ("change", "fault"),
    [
        (without_the_first, "22-11 is missing"),
        (with_the_first_twice, "22-11 is one too many"),
        (with_the_first_twice_and_the_last_missing, "33-11 is missing; 22-11 is one too many"),
        (with_a_stranger, "11-99 is one too many"),
    ],
)
def test_a_pool_without_each_match_once_is_refused(change, fault):
    pool = example("points-scored")
    teams, results = teams_of(pool), change(results_of(pool))

    with pytest.raises(ValueError, match=fault):
        final_table(teams, results)


@pytest.mark.parametrize(
    ("home", "away", "status"),
    [
        (70, 70, "finished"),
        (-1, 70, "finished"),
        (70, -1, "finished"),
        (None, None, "finished"),
        (None, None, "scheduled"),
        (None, None, "no_result"),
        (40, 38, "live"),
        (20, 1, "forfeit"),
        (21, 0, "forfeit"),
        (0, 0, "forfeit"),
    ],
)
def test_a_match_without_a_valid_result_is_refused(home, away, status):
    pool = example("points-scored")
    results = [Result(22, 11, home, away, status), *results_of(pool)[1:]]
    teams = teams_of(pool)

    with pytest.raises(ValueError, match="22-11 has no valid result"):
        final_table(teams, results)
