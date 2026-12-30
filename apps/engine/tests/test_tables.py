"""What the places of a final table say, and which ties they need ended."""

import json
from pathlib import Path

import pytest

from engine.season.championships import Championship, Places
from engine.season.last_season import PastPool
from engine.season.pools import Entry
from engine.season.tables import Tables, says
from engine.shared.ranking import Result

EXAMPLES = Path(__file__).parents[3] / "fixtures" / "ranking"


def example(name):
    return json.loads((EXAMPLES / f"{name}.json").read_text())


def tables_of(pool, up=0, down=0):
    # The larger a team's number, the smaller its club's: neither may decide.
    entries = {row["team"]: Entry(10000 - row["team"], 1) for row in pool["table"]}
    past = PastPool(pool["pool"], entries, [Result(**match) for match in pool["matches"]])
    championship = Championship("U13", "male", None, 29, 1, [[*entries.values()]], Places(up), Places(down))
    tables = Tables(
        [(championship, [past])], season=pool["season"], rules_version=pool["rules_version"]
    )
    return tables, past, {entry: team for team, entry in entries.items()}


@pytest.mark.parametrize("name", sorted(path.stem for path in EXAMPLES.glob("*.json")))
def test_the_order_is_that_of_the_worked_examples(name):
    pool = example(name)
    expected = []
    for row in pool["table"]:
        [tie] = [tie for tie in pool["ties"] if tie["rank"] == row["rank"]] or [{"teams": [row["team"]]}]
        expected += [team for team in tie["teams"] if team not in expected]
    tables, past, team_of = tables_of(pool)

    assert [team_of[entry] for entry in tables.order(past)] == expected
    # No place up nor down: nobody needed an order.
    assert tables.ties == []


@pytest.mark.parametrize("name", sorted(path.stem for path in EXAMPLES.glob("*.json")))
def test_a_tie_is_kept_when_a_place_up_or_down_falls_inside_it(name):
    pool = example(name)
    size = len(pool["table"])
    for tie in pool["ties"]:
        written = {key: tie[key] for key in ("pool", "teams", "separated_by", "draws")}
        ahead, level = tie["rank"] - 1, len(tie["teams"])
        for places in range(size + 1):
            inside = ahead < places < ahead + level
            for tables, _, _ in (tables_of(pool, up=places), tables_of(pool, down=size - places)):
                assert (written in [kept._asdict() for kept in tables.ties]) == inside


def test_the_criterion_that_counts_is_the_first_between_the_two():
    pool = example("compared-once")
    [tie] = pool["ties"]
    tables, past, _ = tables_of(pool)
    order = tables.order(past)[tie["rank"] - 1 :][: len(tie["teams"])]
    for place in range(len(tie["separated_by"])):
        tables.chosen(order[: place + 1], order[place + 1 :])
        # Said again from the other side, or for a part of them, it is the same decision.
        tables.chosen(order[place + 1 :], order[: place + 1])

    assert sum(tables.decided_by.values()) == len(tie["separated_by"])
    assert set(tables.decided_by) == set(tie["separated_by"])
    assert [kept._asdict() | {"rank": tie["rank"]} for kept in tables.ties] == [tie]


def test_the_first_criterion_between_two_teams_that_do_not_follow_one_another():
    pool = example("compared-once")
    # 22 is before 33 by the difference between them, and 33 before 11 by the points scored.
    tables, past, team_of = tables_of(pool)
    entry = {team: entry for entry, team in team_of.items()}
    tables.chosen([entry[22]], [entry[11]])

    assert tables.decided_by == {"difference_between": 1}


def test_between_pools_the_wins_count_before_the_difference_and_the_club_number_last():
    def pool(id_, club, *scores):
        ours, theirs = id_ * 10 + 1, id_ * 10 + 2
        there_and_back = zip([(ours, theirs), (theirs, ours)], scores, strict=True)
        results = [Result(*teams, *score, "finished") for teams, score in there_and_back]
        return PastPool(id_, {ours: Entry(club, 1), theirs: Entry(club + 1, 1)}, results)

    pools = [
        # Won once by 50 and lost by one; won twice, by one; the same again.
        pool(1, 10, (100, 50), (61, 60)), pool(2, 30, (70, 69), (69, 70)), pool(3, 20, (70, 69), (69, 70)),
    ]
    divided = [[*pool.teams.values()] for pool in pools]
    championship = Championship("U13", "male", None, 29, 1, divided, Places(), Places())
    tables = Tables([(championship, pools)], season=2026, rules_version=1)
    firsts = [Entry(10, 1), Entry(20, 1), Entry(30, 1)]

    assert tables.best_first(firsts) == [Entry(20, 1), Entry(30, 1), Entry(10, 1)]
    # The last of each: one win is better than none.
    lasts = [Entry(11, 1), Entry(21, 1), Entry(31, 1)]
    assert tables.worst_first(lasts) == [Entry(31, 1), Entry(21, 1), Entry(11, 1)]


def test_a_choice_that_was_not_made_by_the_order_decides_nothing():
    pool = example("draw-of-six")
    tables, past, _ = tables_of(pool)
    order = tables.order(past)
    tables.chosen([order[0], order[3]], [order[1]])

    assert tables.ties == []
    assert not tables.decided_by


def test_what_a_place_says():
    # Eight teams. One goes up and maybe the next, two go down and maybe the one before.
    up, down = Places(1, 2, 3), Places(2, 1, 3)
    assert [says(place, 8, up, down) for place in range(1, 9)] == [
        "up", "maybe up", "stays", "stays", "stays", "maybe down", "down", "down",
    ]
    assert {says(place, 8, Places(), Places()) for place in range(1, 9)} == {"stays"}
