"""What must be true of a season made from the one before, whatever was drawn and won."""

import random
from collections import Counter, defaultdict
from itertools import pairwise

import pytest
from conftest import COMMITTEE_OF

from engine.season.movement import move
from engine.season.pools import Entry
from engine.season.tables import Tables

REASONS_OF = {
    "up": {"place_free", "league_took_over"},
    "stays": {"club_already_above", "not_among_best", "relegation_cancelled", "league_took_over"},
    "down": {"club_already_above", "first_team_came_down", "made_room", "own_league_opened"},
}


@pytest.fixture(scope="module", params=[1, 2], ids=["second", "third"])
def summer(request, seasons):
    return seasons[request.param]


@pytest.fixture(scope="module")
def before(summer):
    return {r.player.id: r for r in summer[0].registrations}


@pytest.fixture(scope="module")
def after(summer):
    season = summer[1]
    every = [r for team in season.teams for r in team.players.values()] + season.without_team
    assert len({r.player.id for r in every}) == len(every)
    return {r.player.id: r for r in every}


def department(registration):
    return COMMITTEE_OF[registration.club_id], registration.player.gender


def test_one_player_in_four_stops_and_as_many_start_in_each_department(before, after):
    stopped = Counter(department(r) for number, r in before.items() if number not in after)
    started = Counter(department(r) for number, r in after.items() if number not in before)

    assert stopped == started
    assert len(before) == len(after)
    assert sum(stopped.values()) / len(before) == pytest.approx(0.24, abs=0.005)
    assert min(after.keys() - before.keys()) > max(before)


def test_those_who_stay_are_the_same_players(before, after):
    for number in before.keys() & after.keys():
        old, new = before[number], after[number]
        assert new.player == old.player
        assert new.season == old.season + 1
        assert new.height_cm >= old.height_cm
        if old.season - old.player.birth_date.year >= 18:
            assert new.height_cm == old.height_cm
        # A move stays in the department.
        assert department(new) == department(old)


def test_who_moves_had_no_team_at_home(summer, before, after):
    """Each club keeps as many as its teams can hold: nobody leaves one that had room."""
    room = {
        (team.group.club_id, team.group.gender, team.group.category): 0 for team in summer[1].teams
    }
    for team in summer[1].teams:
        room[team.group.club_id, team.group.gender, team.group.category] += 12 - len(team.players)
    moved = [n for n in before.keys() & after.keys() if before[n].club_id != after[n].club_id]
    assert 0 < len(moved) < 0.08 * len(before)
    with_u21 = {club for club, _, category in room if category == "U21"}
    for number in moved:
        r = after[number]
        # A man of 18 to 20 is no senior where his club has a U21 team.
        young = r.player.gender == "male" and 18 <= r.season - r.player.birth_date.year <= 20
        if young and before[number].club_id in with_u21:
            assert r.category == "Seniors" or room[before[number].club_id, "male", "U21"] == 0
            continue
        # Either no team was left at home, or its teams were full.
        assert room.get((before[number].club_id, r.player.gender, r.category), 0) == 0


def test_few_teams_disappear(summer):
    last, season = summer
    old = {(c.category, c.gender, e) for c, pools in last.championships for p in pools for e in p.teams.values()}
    new = {(t.group.category, t.group.gender, Entry(t.group.club_id, t.number)) for t in season.teams}

    assert len(old - new) < 0.05 * len(old)


def heights(championships):
    """Where each team plays: the level, then the division."""
    found = {}
    for c in championships:
        level = 2 if c.committee_id is not None else 1 if c.league_id is not None else 0
        found |= {(c.category, c.gender, entry): (level, c.division) for pool in c.pools for entry in pool}
    return found


def announced(last):
    """What each team's place says, read from the results as a visitor would, and the pools
    whose tied teams share a place that decides."""
    told = {}
    for c, pools in last.championships:
        for pool in pools:
            points, difference = Counter(), Counter()
            for home, away, home_score, away_score, status in pool.results:
                margin = home_score - away_score
                for team, won_by in ((home, margin), (away, -margin)):
                    points[team] += 2 if won_by > 0 else 0 if status == "forfeit" else 1
                    difference[team] += won_by
            order = sorted(pool.teams, key=lambda team: (-points[team], -difference[team]))
            size = len(order)
            words = ["stays"] * size
            words[: c.up.sure] = ["up"] * c.up.sure
            if c.up.shared:
                words[c.up.sure] = "maybe up"
            for place in range(c.down.sure):
                words[size - 1 - place] = "down"
            if c.down.shared:
                words[size - 1 - c.down.sure] = "maybe down"
            for place, team in enumerate(order):
                level = [
                    word for other, word in zip(order, words, strict=True)
                    if (points[other], difference[other]) == (points[team], difference[team])
                ]
                told[c.category, c.gender, pool.teams[team]] = pool.id, words[place], set(level)
    return told


def test_what_a_team_is_told_is_what_happens(summer):
    last, season = summer
    old = heights([c for c, _ in last.championships])
    new = heights([c for c, _, _ in season.calendar])
    ended = {(tie.pool, number) for tie in season.ties for number in tie.teams}
    number_of = {
        (c.category, c.gender, entry): (pool.id, number)
        for c, pools in last.championships for pool in pools for number, entry in pool.teams.items()
    }
    as_told = Counter()
    for team, (_, word, level) in announced(last).items():
        if len(level) > 1:
            # "Possible" on the page, until the season's own record says how it was ended.
            assert number_of[team] in ended
        if team not in new:
            assert team not in season.reasons
            continue
        way = "up" if new[team] < old[team] else "down" if new[team] > old[team] else "stays"
        reason = season.reasons.get(team)
        words = level if len(level) > 1 else {word}
        if reason:
            assert reason in REASONS_OF[way]
        else:
            assert any(way in w or (way, w) == ("stays", "maybe down") for w in words), (team, words, way)
            as_told[way] += 1
        if words == {word} and way in word:
            assert reason is None
    assert season.reasons.keys() <= old.keys()
    assert min(as_told[way] for way in ("up", "stays", "down")) > 100
    assert len(season.reasons) < 0.12 * len(old)


def test_who_won_a_place_up_goes_up_unless_the_club_is_in_the_way(summer):
    last, season = summer
    old = heights([c for c, _ in last.championships])
    new = heights([c for c, _, _ in season.calendar])
    for team, (_, _, level) in announced(last).items():
        if level == {"up"} and team in new and new[team] >= old[team]:
            category, gender, (club, number) = team
            assert number > 1
            assert season.reasons[team] in ("club_already_above", "first_team_came_down", "made_room")
            assert new[category, gender, Entry(club, number - 1)] >= (
                (old[team][0], old[team][1] - 1) if old[team][1] > 1 else (old[team][0] - 1, 0)
            )


def test_a_first_team_is_said_to_come_down_when_it_did(summer):
    last, season = summer
    old = heights([c for c, _ in last.championships])
    new = heights([c for c, _, _ in season.calendar])
    for team, reason in season.reasons.items():
        category, gender, (club, number) = team
        before = category, gender, Entry(club, number - 1)
        came_down = before in old and new[before] > old[before] and new[before] >= old[team]
        if reason in ("first_team_came_down", "made_room"):
            assert (reason == "first_team_came_down") == came_down


@pytest.mark.parametrize("share", [0.1, 0.3, 0.6])
def test_every_rule_holds_whatever_is_lost(seasons, share):
    """Clubs lose teams at random, far more than in any summer."""
    last = seasons[1][0]
    championships = defaultdict(list)
    for c, pools in last.championships:
        championships[c.category, c.gender].append((c, pools))
    for (category, gender), of_group in championships.items():
        for attempt in range(4):
            chance = random.Random(f"{share} {attempt} {category} {gender}")
            entries = [entry for c, _ in of_group for pool in c.pools for entry in pool]
            kept = Counter(entry.club_id for entry in entries if chance.random() > share)
            entries = {entry for entry in entries if entry.number <= kept[entry.club_id]}
            tables = Tables(of_group, season=2026, rules_version=1)
            moved = move(chance, category, gender, of_group, tables, entries, last.clubs)
            verify(moved, entries)


def verify(moved, entries):
    ladder = moved.ladder
    organisers = [(0, None, ladder.national)]
    organisers += [(1, league, divisions) for league, divisions in ladder.regional.items()]
    organisers += [(2, committee, divisions) for committee, divisions in ladder.departmental.items()]
    placed = Counter(moved.left_out)
    height = {}
    for level, _, divisions in organisers:
        for number, division in enumerate(divisions, start=1):
            sizes = [len(pool) for pool in division]
            assert min(sizes) >= 8
            assert max(sizes) <= 12 or (len(sizes) == 1 and sizes[0] <= 15)
            for pool in division:
                placed.update(pool)
                height |= {entry: (level, number, number == len(divisions)) for entry in pool}
    assert placed == Counter(entries)
    for (club, number), (level, division, is_last) in height.items():
        if number > 1 and Entry(club, number - 1) in height:
            above = height[Entry(club, number - 1)]
            if above[:2] >= (level, division):
                assert above[:2] == (level, division)
                assert is_last
                assert level == 2 or COMMITTEE_OF[club] not in ladder.departmental


def test_a_new_team_starts_in_the_last_division(summer):
    last, season = summer
    old = heights([c for c, _ in last.championships])
    lowest = defaultdict(int)
    for c, _, _ in season.calendar:
        key = c.category, c.gender, c.league_id, c.committee_id
        lowest[key] = max(lowest[key], c.division)
    started = 0
    opened = {(c.category, c.gender, c.committee_id) for c, _ in last.championships}
    for c, pool, _ in season.calendar:
        for entry in pool:
            if (c.category, c.gender, entry) not in old:
                started += 1
                # Unless its department's championship is new too, and starts with several.
                if (c.category, c.gender, c.committee_id) in opened and c.committee_id is not None:
                    assert c.division >= lowest[c.category, c.gender, None, c.committee_id] - 1
    assert started


def test_every_reason_and_every_way_is_met(seasons):
    reasons = Counter(reason for _, season in seasons for reason in season.reasons.values())

    assert reasons.keys() >= {
        "not_among_best", "club_already_above", "place_free", "relegation_cancelled", "made_room",
        "first_team_came_down", "league_took_over",
    }


def test_the_seasons_follow_one_another(seasons):
    assert [season.year for _, season in seasons] == [2026, 2027, 2028]
    for (_, one), (last, _) in pairwise(seasons):
        assert last.year == one.year
