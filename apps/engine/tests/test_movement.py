"""Who goes up and down after a season, on small examples worked out by hand. The draws were
made with sha256sum, on the text docs/engine.md gives."""

import random
from collections import Counter
from itertools import count, permutations

import pytest

from engine.season.championships import Ladder, championships_of
from engine.season.last_season import PastPool
from engine.season.movement import move
from engine.season.pools import Entry
from engine.season.tables import Tables
from engine.season.whole_season import Clubs
from engine.shared.ranking import Result, Tie

# Four departments of one league. Club 5601 is of the 56.
LEAGUE_OF = {22: 53, 29: 53, 35: 53, 56: 53}
COMMITTEE_OF = {code * 100 + n: code for code in LEAGUE_OF for n in range(100)}


def first(*numbers, of=29):
    """The first teams of these clubs of a department."""
    return [Entry(of * 100 + number, 1) for number in numbers]


def second(number, of=29):
    return Entry(of * 100 + number, 2)


def pool_of(id_, order):
    """A pool that ended in this order: the better team won 70-60, twice. Teams given together
    are level to the end: each beat the others at home, 80-79. The first is number 101 in pool
    1, the next 102."""
    groups = [group if type(group) is tuple else (group,) for group in order]
    height = {entry: place for place, group in enumerate(groups) for entry in group}
    teams = dict(zip(count(id_ * 100 + 1), height, strict=False))
    results = []
    for home, away in permutations(teams, 2):
        better = height[teams[away]] - height[teams[home]]
        score = (80, 79) if better == 0 else (70, 60) if better > 0 else (60, 70)
        results.append(Result(home, away, *score, "finished"))
    return PastPool(id_, teams, results)


def summer(*, department=None, region=(), national=(), gone=(), new=()):
    """What a season that ended like this becomes. Divisions are lists of pools, the highest
    first; pools are numbered from 1, the national ones first, then the region's."""
    ids = count(1)

    def played(divisions):
        return [[pool_of(next(ids), order) for order in division] for division in divisions]

    past = {"national": played(national), 53: played(region)}
    past |= {code: played(divisions) for code, divisions in (department or {}).items()}

    def entries(divisions):
        return [[list(pool.teams.values()) for pool in division] for division in divisions]

    ladder = Ladder("Seniors", "male", entries(past["national"]))
    if region:
        ladder.regional[53] = entries(past[53])
    ladder.departmental = {code: entries(past[code]) for code in department or {}}
    championships = [
        (c, past[c.committee_id or c.league_id or "national"][c.division - 1])
        for c in championships_of(ladder, COMMITTEE_OF, LEAGUE_OF)
    ]
    before = {entry for c, _ in championships for pool in c.pools for entry in pool}
    tables = Tables(championships, season=2026, rules_version=1)
    moved = move(
        random.Random(1), "Seniors", "male", championships, tables,
        (before - set(gone)) | set(new), Clubs(COMMITTEE_OF, LEAGUE_OF),
    )
    return moved, tables


def teams(divisions):
    return [{entry for pool in division for entry in pool} for division in divisions]


FIRST_DIVISION = first(1, 2, 3, 4, 5, 6, 7, 8)
SECOND_DIVISION = first(11, 12, 13, 14, 15, 16, 17, 18, 19, 20)


def test_the_first_goes_up_and_the_last_goes_down():
    moved, tables = summer(department={29: [[FIRST_DIVISION], [SECOND_DIVISION]]})

    assert teams(moved.ladder.departmental[29]) == [
        set(first(1, 2, 3, 4, 5, 6, 7, 11)), set(first(8, 12, 13, 14, 15, 16, 17, 18, 19, 20)),
    ]
    assert moved.reasons == {}
    assert tables.ties == []


def test_a_tie_for_the_place_up_is_ended_and_kept():
    # The draw: 7652... for 201, f778... for 202.
    order = [tuple(first(12, 11)), *first(13, 14, 15, 16, 17, 18, 19, 20)]
    moved, tables = summer(department={29: [[FIRST_DIVISION], [order]]})

    # Team 201 is club 12's, the larger of the two club numbers.
    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 3, 4, 5, 6, 7, 12))
    assert tables.ties == [Tie(2, [201, 202], ["draw"], [[201, 202]])]
    assert tables.decided_by == {"draw": 1}
    # Each did what its place said, once the tie was ended.
    assert moved.reasons == {}


def test_a_tie_for_the_place_down_is_ended_and_kept():
    # The draw: 2d8e... for 107, 8071... for 108. The best first, so 108 goes down.
    order = [*first(1, 2, 3, 4, 5, 6), tuple(first(8, 7))]
    moved, tables = summer(department={29: [[order], [SECOND_DIVISION]]})

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 3, 4, 5, 6, 8, 11))
    assert tables.ties == [Tie(1, [107, 108], ["draw"], [[107, 108]])]
    assert tables.decided_by == {"draw": 1}


def test_a_tie_where_no_place_decides_is_left_alone():
    order = [*first(11, 12), tuple(first(13, 14)), *first(15, 16, 17, 18, 19, 20)]
    _, tables = summer(department={29: [[FIRST_DIVISION], [order]]})

    assert tables.ties == []
    assert not tables.decided_by


def test_a_tied_team_that_cannot_go_up_is_passed_over_and_the_order_stays():
    # The draw: 3e3b... for 202, 94df... for 201, c7d7... for 203.
    order = [(*first(11), second(1), *first(12)), *first(13, 14, 15, 16, 17, 18, 19, 20)]
    moved, tables = summer(department={29: [[FIRST_DIVISION], [order]]})

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 3, 4, 5, 6, 7, 11))
    assert moved.reasons == {second(1): "club_already_above", first(11)[0]: "place_free"}
    assert tables.ties == [Tie(2, [202, 201, 203], ["draw", "draw"], [[201, 202, 203]])]
    assert tables.decided_by == {"draw": 1}


def test_a_tied_team_that_is_no_more_leaves_its_place_to_the_next():
    order = [tuple(first(11, 12)), *first(13, 14, 15, 16, 17, 18, 19, 20)]
    moved, tables = summer(department={29: [[FIRST_DIVISION], [order]]}, gone=first(11))

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 3, 4, 5, 6, 7, 12))
    assert moved.reasons == {first(12)[0]: "place_free"}
    # Its number of last season is still in the record.
    assert tables.ties == [Tie(2, [201, 202], ["draw"], [[201, 202]])]
    # The draw did not choose between them: one was left.
    assert not tables.decided_by


def test_a_division_left_too_small_keeps_the_team_that_was_due_down():
    moved, _ = summer(department={29: [[FIRST_DIVISION], [SECOND_DIVISION]]}, gone=first(3))

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 4, 5, 6, 7, 8, 11))
    assert moved.reasons == {first(8)[0]: "relegation_cancelled"}


def test_then_one_more_team_goes_up():
    moved, _ = summer(department={29: [[FIRST_DIVISION], [SECOND_DIVISION]]}, gone=first(3, 8))

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 4, 5, 6, 7, 11, 12))
    assert moved.reasons == {first(12)[0]: "place_free"}


def test_as_many_go_up_as_down_while_the_division_holds():
    larger = first(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)
    lower = first(11, 12, 13, 14, 15, 16, 17, 18)
    moved, _ = summer(department={29: [[larger], [lower]]}, gone=first(3))

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 4, 5, 6, 7, 8, 9, 11))
    assert moved.reasons == {}


def test_a_tie_can_decide_who_stays_after_all():
    # Two pools below, so two go down: 7 and 8, level. The draw puts 107, club 8's, first.
    top = [*first(1, 2, 3, 4, 5, 6), tuple(first(8, 7))]
    pools = [first(11, 12, 13, 14, 15, 16, 17, 18, 19), first(21, 22, 23, 24, 25, 26, 27, 28, 29)]
    moved, tables = summer(department={29: [[top], pools]}, gone=first(3))

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 4, 5, 6, 8, 11, 21))
    assert moved.reasons == {first(8)[0]: "relegation_cancelled"}
    assert tables.ties == [Tie(1, [107, 108], ["draw"], [[107, 108]])]
    assert tables.decided_by == {"draw": 1}


def test_a_tie_can_decide_who_makes_room():
    # Two teams come down from the region, and one goes up there: thirteen for one pool of
    # twelve. The draw: 8f8c... for 211, b9b5... for 210, club 10's, which goes down.
    region = [*first(*range(51, 57), of=56), *first(51, 52, 53, 54)]
    top = [*first(1, 2, 3, 4, 5, 6, 7, 8, 9), tuple(first(10, 11)), *first(12)]
    lower = first(21, 22, 23, 24, 25, 26, 27, 28)
    moved, tables = summer(
        region=[[region]],
        department={29: [[top], [lower]], 56: [[first(*range(1, 11), of=56)]]},
    )

    assert teams(moved.ladder.departmental[29])[0] == set(first(*range(2, 10), 11, 21, 53, 54))
    assert moved.reasons == {first(10)[0]: "made_room"}
    assert tables.ties == [Tie(2, [211, 210], ["draw"], [[210, 211]])]
    assert tables.decided_by == {"draw": 1}


def test_a_tie_can_decide_who_falls_when_two_divisions_are_cut_again():
    # As below, eight places for twelve teams and a champion. The draw puts 107 first.
    larger = [*first(1, 2, 3, 4, 5, 6), tuple(first(8, 7)), *first(9, 10, 11, 12)]
    lower = first(21, 22, 23, 24, 25, 26, 27, 28)
    moved, tables = summer(department={29: [[larger], [lower]]}, gone=first(25, 26, 27, 28))

    assert teams(moved.ladder.departmental[29])[0] == set(first(1, 2, 3, 4, 5, 6, 8, 21))
    assert tables.ties == [Tie(1, [107, 108], ["draw"], [[107, 108]])]
    assert tables.decided_by == {"draw": 1}


def test_a_first_team_that_comes_down_sends_its_second_team_lower():
    pools = [
        [*first(11, 12, 13), second(8), *first(14, 15, 16, 17)],
        first(21, 22, 23, 24, 25, 26, 27, 28),
    ]
    lowest = first(31, 32, 33, 34, 35, 36, 37, 38)
    moved, _ = summer(department={29: [[FIRST_DIVISION], pools, [lowest]]})

    # Two places between each: 7 and 8 come down, 11 and 21 go up, then 31 and 32.
    top, middle, bottom = teams(moved.ladder.departmental[29])
    assert top == set(first(1, 2, 3, 4, 5, 6, 11, 21))
    # Fifteen teams are left for two pools of eight: one of the two last ones stays.
    assert middle == set(first(7, 8, 12, 13, 14, 15, 16, 17, 22, 23, 24, 25, 26, 27, 31, 32))
    assert second(8) in bottom
    assert moved.reasons == {
        second(8): "first_team_came_down", first(17)[0]: "relegation_cancelled",
    }


def test_a_champion_goes_up_even_when_two_divisions_are_cut_again():
    larger = first(*range(1, 13))
    lower = first(21, 22, 23, 24, 25, 26, 27, 28)
    moved, _ = summer(department={29: [[larger], [lower]]}, gone=first(25, 26, 27, 28))

    # Four teams are too few for a division. The sixteen make two of eight.
    assert teams(moved.ladder.departmental[29]) == [
        set(first(1, 2, 3, 4, 5, 6, 7, 21)), set(first(8, 9, 10, 11, 12, 22, 23, 24)),
    ]
    assert moved.reasons == dict.fromkeys(first(8, 9, 10, 11), "made_room")


def test_two_divisions_too_small_together_join_the_one_above():
    middle = [first(11, 12, 13, 14, 15, 16, 17, 18), first(21, 22, 23, 24, 25, 26, 27, 28)]
    lowest = first(31, 32, 33, 34, 35, 36, 37, 38)
    gone = first(*range(13, 19), *range(23, 29), *range(33, 39))
    moved, _ = summer(department={29: [[FIRST_DIVISION], middle, [lowest]]}, gone=gone)

    # 8, 6 and nobody would be left: one division of fourteen.
    assert teams(moved.ladder.departmental[29]) == [
        set(first(1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 21, 22, 31, 32))
    ]


def test_a_division_that_cannot_be_filled_has_fewer_pools():
    # Below, only second teams, whose first ones are in the middle.
    pools = [first(11, 12, 13, 14, 15, 16, 17, 18), first(21, 22, 23, 24, 25, 26, 27, 28)]
    seconds = [second(n) for n in (11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24)]
    moved, _ = summer(department={29: [[FIRST_DIVISION], pools, [seconds]]}, gone=first(25, 26, 27))

    # 11 and 21 go up, and their second teams behind them. Even with 18 and 28, who were due
    # down, that is fifteen teams: too few for two pools.
    divisions = moved.ladder.departmental[29]
    assert [[len(pool) for pool in division] for division in divisions] == [[8], [15], [10]]
    assert {second(11), second(21), *first(18, 28)} <= teams(divisions)[1]


def test_a_second_team_that_wins_its_pool_can_go_down_when_its_division_is_cut():
    pools = [[second(11), *first(*range(21, 32))], first(41, 11, *range(42, 52))]
    new = [second(1), second(2), second(3), second(4)]
    moved, _ = summer(department={29: [[FIRST_DIVISION], pools]}, new=new)

    # The second team of 11 cannot go above the first: 21 goes up instead, and 41. The last
    # division then has 28 teams: 18 make its two pools, one of each club, the others a new one.
    top, middle, bottom = teams(moved.ladder.departmental[29])
    assert top == set(first(1, 2, 3, 4, 5, 6, 21, 41))
    assert first(11)[0] in middle
    assert {second(11), *new} <= bottom
    assert (len(middle), len(bottom)) == (18, 10)
    assert moved.reasons[second(11)] == "made_room"
    assert moved.reasons[first(21)[0]] == "place_free"


def test_a_new_team_starts_at_the_bottom():
    new = [second(1), *first(30)]
    moved, _ = summer(department={29: [[FIRST_DIVISION], [SECOND_DIVISION]]}, new=new)

    assert set(new) <= teams(moved.ladder.departmental[29])[1]
    assert moved.reasons == {}


REGION = [*first(1), *first(1, of=56), *first(2), *first(2, of=56), *first(3), *first(3, of=56),
          *first(4), *first(4, of=56)]


def test_a_department_left_under_eight_teams_plays_in_its_region():
    of_56 = first(11, 12, 13, 14, 15, 16, 17, 18, of=56)
    moved, _ = summer(
        region=[[REGION]], department={29: [[SECOND_DIVISION]], 56: [[of_56]]},
        gone=first(18, of=56),
    )

    # Two champions go up, and the last two of the region down. The seven of the 56 come back.
    region = {*first(1, 2, 3, 11), *first(1, 2, 3, 4, 11, 12, 13, 14, 15, 16, 17, of=56)}
    assert teams(moved.ladder.regional[53]) == [region]
    assert list(moved.ladder.departmental) == [29]
    assert moved.reasons == dict.fromkeys(
        first(4, 12, 13, 14, 15, 16, 17, of=56), "league_took_over"
    )


def test_a_department_with_eight_teams_again_has_its_own_championship():
    region = [*first(1, 2, 3), *first(1, 2, 3, 4, 5, of=56), second(1, of=56), *first(4, 5, 6)]
    new = [second(2, of=56), second(3, of=56), second(4, of=56), second(5, of=56),
           *first(6, 7, 8, of=56)]
    moved, _ = summer(region=[[region]], department={29: [[SECOND_DIVISION]]}, new=new)

    assert teams(moved.ladder.departmental[56]) == [{*new, second(1, of=56)}]
    assert moved.reasons == {second(1, of=56): "own_league_opened"}


def test_teams_that_no_region_can_hold_have_no_championship():
    moved, _ = summer(department={29: [[first(1, 2, 3, 4, 5, 6, 7, 8)]]}, gone=first(8))

    assert moved.ladder.regional == moved.ladder.departmental == {}
    assert moved.left_out == first(1, 2, 3, 4, 5, 6, 7)
    assert moved.reasons == {}


def test_a_region_is_made_for_a_department_that_has_become_too_small():
    of_56 = first(11, 12, 13, 14, 15, 16, 17, 18, of=56)
    moved, _ = summer(department={29: [[SECOND_DIVISION]], 56: [[of_56]]}, gone=first(17, 18, of=56))

    # Six must play there. The best two of the 29 join them, and eight stay at home.
    assert teams(moved.ladder.regional[53]) == [{*first(11, 12), *of_56[:6]}]
    assert teams(moved.ladder.departmental[29]) == [set(first(13, 14, 15, 16, 17, 18, 19, 20))]
    assert moved.reasons == {
        **dict.fromkeys(of_56[:6], "league_took_over"), **dict.fromkeys(first(11, 12), "place_free"),
    }


def test_champions_of_several_pools_are_compared_by_what_they_won():
    def pool(code):
        return first(*range(1, 11), of=code)

    # Three places for four champions. The 22's lost a match, to a team it is level with: its
    # club has the smallest number, which would only count after the results.
    level = [tuple(first(1, 2, of=22)), *first(*range(3, 11), of=22)]
    region = [*first(91, 92, 93, 94), *first(91, 92, 93, 94, of=35)]
    moved, tables = summer(
        region=[[region]],
        department={22: [[level]], 29: [[pool(29)]], 35: [[pool(35)]], 56: [[pool(56)]]},
    )

    [up] = teams(moved.ladder.regional[53])
    assert {*first(1), *first(1, of=35), *first(1, of=56)} < up
    [tie] = tables.ties
    champion = Entry(2200 + tie.teams[0] % 100, 1)
    assert moved.reasons == {champion: "not_among_best"}
    assert not tables.decided_by


def test_a_shared_place_down_is_for_the_worst_of_the_teams_next_in_line():
    # Three places down for two pools. Club 27 is seventh too, but won a match more than 17.
    middle = [
        first(11, 12, 13, 14, 15, 16, 17, 18),
        [*first(21, 22, 23, 24, 25), tuple(first(26, 27)), *first(28)],
    ]
    lower = [first(*range(start, start + 8)) for start in (31, 41, 51)]
    moved, _ = summer(department={29: [[FIRST_DIVISION], middle, lower]})

    _, second_division, third_division = teams(moved.ladder.departmental[29])
    assert set(first(16, 26, 27, 31, 41, 51)) <= second_division
    assert set(first(17, 18, 28)) <= third_division
    assert moved.reasons == {}


def test_a_team_due_down_that_goes_up_instead_is_placed_once():
    # Division 1 needs two more. Those before 12 have their first team in it.
    middle = [*first(11), *(second(n) for n in range(1, 7)), *first(12)]
    moved, _ = summer(
        department={29: [[FIRST_DIVISION], [middle], [first(*range(21, 31))]]}, gone=first(7, 8)
    )

    placed = Counter(e for division in moved.ladder.departmental[29] for pool in division for e in pool)
    assert set(placed.values()) == {1}
    assert teams(moved.ladder.departmental[29])[0] >= set(first(11, 12))
    assert moved.reasons[first(12)[0]] == "place_free"


def test_two_regional_divisions_joined_send_second_teams_back_to_their_department():
    region = [[FIRST_DIVISION], [[second(n) for n in range(1, 9)]]]
    moved, _ = summer(
        region=region, department={29: [[first(*range(21, 32))]]}, gone=[*first(8), second(8)]
    )

    # Seven first teams, then: the best of the department come up to make eight.
    [up] = teams(moved.ladder.regional[53])
    assert set(first(1, 2, 3, 4, 5, 6, 7, 21)) <= up
    assert {entry.number for entry in up} == {1}
    seconds = {second(n) for n in range(1, 8)}
    assert seconds <= set().union(*teams(moved.ladder.departmental[29]))
    assert {moved.reasons[entry] for entry in seconds} == {"club_already_above"}


def test_a_champion_whose_first_team_is_in_the_joined_division_stays_in_its_department():
    # Seven first teams above, six second teams below, and the second team of 1 that goes up
    # among them: joined, the region has room for first teams only.
    moved, _ = summer(
        region=[[first(*range(1, 11))], [[second(n) for n in range(2, 10)]]],
        department={29: [[[second(1), *first(*range(21, 33))]]]},
        gone=[*first(8, 9, 10), second(8), second(9)],
    )

    assert second(1) in set().union(*teams(moved.ladder.departmental[29]))
    assert {entry.number for entry in set().union(*teams(moved.ladder.regional[53]))} == {1}
    assert moved.reasons[second(1)] == "club_already_above"


def test_a_first_team_that_comes_down_into_a_division_then_cut_in_two():
    # Club 8's first team comes down from the region; its second was third of the only division.
    region = [*first(1, 2, 3, 4, 5, 6, 7), *first(1, of=56), *first(8)]
    home = [*first(11, 12), second(8), *first(*range(13, 22))]
    new = first(*range(31, 36))
    moved, _ = summer(region=[[region]], department={29: [[home]]}, new=new)

    top, bottom = teams(moved.ladder.departmental[29])
    assert first(8)[0] in top
    assert second(8) in bottom
    assert moved.reasons[second(8)] == "first_team_came_down"
    # The others that go down only make room.
    assert {why for entry, why in moved.reasons.items() if entry.number == 1} == {"made_room"}


def test_a_tied_team_whose_department_joins_the_region_has_both_a_record_and_a_reason():
    # The two level at the place up. The draw: 7652... for 201, club 12's, before 202.
    of_56 = [tuple(first(12, 11, of=56)), *first(13, 14, 15, 16, 17, 18, of=56)]
    moved, tables = summer(
        region=[[first(*range(1, 11))]], department={56: [[of_56]]}, gone=first(18, of=56),
    )

    assert teams(moved.ladder.regional[53])[-1] >= set(first(11, 13, 14, 15, 16, 17, of=56))
    assert tables.ties == [Tie(2, [201, 202], ["draw"], [[201, 202]])]
    # The one that won the place did as its place said.
    assert first(12, of=56)[0] not in moved.reasons
    assert moved.reasons[first(11, of=56)[0]] == "league_took_over"


def test_national_pools_stay_at_ten_first_teams():
    n1 = first(*range(41, 51))
    n2 = [first(*range(51, 61)), first(*range(61, 71))]
    region = [second(41), *first(*range(1, 12))]
    moved, _ = summer(
        national=[[n1], n2], region=[[region]], department={29: [[first(*range(21, 31))]]}
    )

    assert [len(pool) for division in moved.ladder.national for pool in division] == [10, 10, 10]
    top, below = teams(moved.ladder.national)
    assert top == set(first(*range(41, 49), 51, 61))
    # The region's champion is a second team: the next four go up.
    assert below == set(first(49, 50, *range(52, 59), *range(62, 69), 1, 2, 3, 4))
    assert teams(moved.ladder.regional[53]) == [
        {second(41), *first(59, 60, 69, 70, 5, 6, 7, 8, 9, 10, 21)}
    ]
    assert moved.reasons == {second(41): "club_already_above", first(4)[0]: "place_free"}


def test_a_national_place_left_empty_goes_first_to_who_was_due_down():
    n1 = first(*range(41, 51))
    n2 = [first(*range(51, 61)), first(*range(61, 71))]
    moved, _ = summer(
        national=[[n1], n2], region=[[first(*range(1, 13))]],
        department={29: [[first(*range(21, 31))]]}, gone=first(45),
    )

    assert [len(pool) for division in moved.ladder.national for pool in division] == [10, 10, 10]
    # The first of the two due down stays in National 1, then the best of the four in National 2.
    [kept_in_1, kept_in_2] = [e for e, why in moved.reasons.items() if why == "relegation_cancelled"]
    assert kept_in_1 == first(49)[0]
    assert kept_in_2 == first(59)[0]
    assert Counter(moved.reasons.values()) == {"relegation_cancelled": 2}


def test_too_few_first_teams_for_the_national_level_stops_the_command():
    n1 = first(*range(41, 51))
    n2 = [first(*range(51, 61)), first(*range(61, 71))]
    region, gone = [[[second(41 + n) for n in range(8)]]], first(45)
    with pytest.raises(ValueError, match="National 2 has 19 teams for 20 places"):
        summer(national=[[n1], n2], region=region, gone=gone)
