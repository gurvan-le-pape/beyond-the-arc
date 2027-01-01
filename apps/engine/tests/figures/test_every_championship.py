"""What must be true of every championship, in a first season and after one summer and two."""

import os
from collections import Counter, defaultdict
from statistics import fmean

import pytest
from conftest import COMMITTEE_OF, LEAGUE_OF

from engine.season.whole_season import Clubs
from engine.shared.players import level_of

SEASONS = ["written"] if os.environ.get("SEASON_DATABASE_URL") else ["first", "second", "third"]


@pytest.fixture(scope="module", params=SEASONS)
def season(request):
    if request.param == "written":
        return request.getfixturevalue("written")[1]
    return request.getfixturevalue("seasons")[SEASONS.index(request.param)][1]


@pytest.fixture(scope="module")
def clubs(written):
    return written[0] if written else Clubs(COMMITTEE_OF, LEAGUE_OF)


@pytest.fixture(scope="module")
def championships(season):
    return list({id(c): c for c, _, _ in season.calendar}.values())


def organiser(championship):
    c = championship
    return c.category, c.gender, c.league_id, c.committee_id


@pytest.fixture(scope="module")
def divisions(championships):
    found = defaultdict(list)
    for championship in championships:
        found[organiser(championship)].append(championship)
    return found


def test_every_team_plays_in_one_pool(season, championships, divisions, clubs):
    entered = Counter(
        (t.group.category, t.group.gender, (t.group.club_id, t.number)) for t in season.teams
    )
    placed = Counter((c.category, c.gender, tuple(e)) for c in championships for pool in c.pools for e in pool)

    assert placed == entered
    assert set(entered.values()) == {1}
    # A club with eight players or more in none: its league has no championship for them.
    without = Counter((r.category, r.player.gender, r.club_id) for r in season.without_team)
    for (category, gender, club), players in without.items():
        if players >= 8:
            committee = clubs.committee_of[club]
            assert (category, gender, None, committee) not in divisions
            assert (category, gender, clubs.league_of[committee], None) not in divisions


def test_pools_have_8_to_12_teams_and_national_ones_ten(championships):
    for c in championships:
        sizes = [len(pool) for pool in c.pools]
        if c.league_id is None and c.committee_id is None:
            assert sizes == [10] * c.division
            assert c.category == "Seniors"
        else:
            # 13 to 15 only when the division has no other pool.
            assert min(sizes) >= 8
            assert max(sizes) <= 12 or (len(sizes) == 1 and sizes[0] <= 15)
            assert max(sizes) - min(sizes) <= 1


def test_the_pyramid(divisions):
    for (_, _, league, committee), of_organiser in divisions.items():
        assert [c.division for c in of_organiser] == list(range(1, len(of_organiser) + 1))
        most = [1, 2] + [4] * 30
        if (league, committee) != (None, None):
            for c, pools in zip(of_organiser, most, strict=False):
                few_clubs = len({entry.club_id for pool in c.pools for entry in pool}) < 8
                assert len(c.pools) <= pools or (c is of_organiser[-1] and few_clubs)


def test_two_teams_of_a_club_meet_only_in_a_last_division_without_another_pool(divisions, clubs, written):
    twice = Counter()
    for (category, gender, league, committee), of_organiser in divisions.items():
        for c in of_organiser:
            in_division = Counter(entry.club_id for pool in c.pools for entry in pool)
            if max(in_division.values()) == 1:
                continue
            assert c is of_organiser[-1]
            assert (league, committee) != (None, None)
            for club, number in in_division.items():
                in_pools = [sum(entry.club_id == club for entry in pool) for pool in c.pools]
                assert max(in_pools) == -(-number // len(c.pools))
                if league is not None and number > 1:
                    # Its department is too small to have its own.
                    assert (category, gender, None, clubs.committee_of[club]) not in divisions
            twice["region" if league is not None else "department"] += 1

    # The made-up clubs must have both. A few real committees may not.
    assert written or (twice["region"] and twice["department"])


def test_a_second_team_is_below_the_first_unless_in_the_last_division(divisions):
    height = {}
    for (category, gender, league, committee), of_organiser in divisions.items():
        level = 0 if (league, committee) == (None, None) else 100 if league is not None else 200
        for c in of_organiser:
            for pool in c.pools:
                for club, number in pool:
                    height[category, gender, club, number] = level + c.division, c is of_organiser[-1]
    seconds = [key for key in height if key[3] > 1]
    for category, gender, club, number in seconds:
        above, _ = height[category, gender, club, number - 1]
        mine, last = height[category, gender, club, number]
        assert above < mine or (above == mine and last)
    assert seconds


def test_the_places_fit_the_smallest_pool_and_balance(divisions, clubs):
    for (category, gender, _, committee), of_organiser in divisions.items():
        for c in of_organiser:
            smallest = min(len(pool) for pool in c.pools)
            assert sum(p.sure + bool(p.shared) for p in (c.up, c.down)) < smallest
            assert c.down.shared < len(c.pools)
        for above, below in zip(of_organiser, of_organiser[1:], strict=False):
            down = above.down.sure * len(above.pools) + above.down.shared
            assert down == below.up.sure * len(below.pools) + below.up.shared
            assert down >= 1
        if committee is not None:
            region = (category, gender, clubs.league_of[committee], None)
            assert (of_organiser[0].up.sure + of_organiser[0].up.shared > 0) == (region in divisions)


def test_as_many_go_up_to_a_region_as_come_down_from_it(divisions, clubs):
    regions = [key for key in divisions if key[2] is not None]
    for category, gender, league, _ in regions:
        down = divisions[category, gender, league, None][-1]
        tops = [
            of_organiser[0] for (c, g, _, committee), of_organiser in divisions.items()
            if (c, g) == (category, gender) and committee is not None and clubs.league_of[committee] == league
        ]
        shared = {(top.up.shared, top.up.rivals) for top in tops if top.up.shared}
        assert len(shared) <= 1
        up = sum(top.up.sure * len(top.pools) for top in tops) + sum(places for places, _ in shared)
        assert up == down.down.sure * len(down.pools) + down.down.shared
        assert all(rivals == sum(len(top.pools) for top in tops) for _, rivals in shared)
    assert regions


def test_nobody_goes_up_from_the_top_nor_down_from_the_bottom(divisions):
    for (category, _, league, committee), of_organiser in divisions.items():
        if (league, committee) == (None, None) or (league is not None and category != "Seniors"):
            assert (of_organiser[0].up.sure, of_organiser[0].up.shared) == (0, 0)
        if committee is not None:
            assert (of_organiser[-1].down.sure, of_organiser[-1].down.shared) == (0, 0)


def test_a_first_season_s_strongest_first_teams_are_national(written, request):
    season = written[1] if written else request.getfixturevalue("seasons")[0][1]
    first_teams = defaultdict(dict)
    for team in season.teams:
        if team.group.category == "Seniors" and team.number == 1:
            level = fmean(level_of(r.player.id) for r in team.players.values())
            first_teams[team.group.gender][team.group.club_id] = level
    national = defaultdict(set)
    for c, pool, _ in season.calendar:
        if c.league_id is None and c.committee_id is None:
            national[c.gender, c.division] |= {entry.club_id for entry in pool}
    # A few committees may have no national level.
    assert written or national
    for (gender, division), clubs in national.items():
        strongest = sorted(first_teams[gender], key=first_teams[gender].get, reverse=True)
        assert clubs == set(strongest[:10] if division == 1 else strongest[10:30])
