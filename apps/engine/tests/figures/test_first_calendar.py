"""What must be true of every match of a first season."""

from collections import Counter
from datetime import date, timedelta

import pytest

from engine.season.calendar import fixtures_of
from engine.season.championships import championships_of
from engine.season.first_draw import first_ladders
from engine.season.players import Player, Registration
from engine.season.teams import Group, Team

SEASON = 2026
# 600 clubs of one to three teams, in 12 departments of 3 leagues.
COMMITTEE_OF = {club: club % 12 for club in range(1, 601)}
LEAGUE_OF = {committee: committee % 3 for committee in range(12)}


@pytest.fixture(scope="module")
def pools(written):
    if written:
        return written[1].calendar
    # The same one everywhere: the calendar does not depend on the players.
    player = Registration(Player(1, "A B", "female", date(2000, 1, 1), "PG"), SEASON, 1, "Seniors", 180)
    teams = [
        Team(Group(club, "female", category), number, {4: player})
        for club in COMMITTEE_OF
        for category in ("U11", "U13", "U15", "U18", "Seniors")
        for number in range(1, 2 + club % 3)
    ]
    ladders, _ = first_ladders(teams, COMMITTEE_OF, LEAGUE_OF, SEASON)
    championships = [c for ladder in ladders for c in championships_of(ladder, COMMITTEE_OF, LEAGUE_OF)]
    return fixtures_of(championships, SEASON)


def test_every_pair_of_a_pool_meets_once_at_each_other_s(pools):
    for _, pool, fixtures in pools:
        assert len({(f.home, f.away) for f in fixtures}) == len(fixtures) == len(pool) * (len(pool) - 1)


def test_no_team_plays_twice_at_one_time_nor_in_one_weekend(pools):
    for championship, _, fixtures in pools:
        weekends = Counter(
            (team, f.starts_at.isocalendar()[:2]) for f in fixtures for team in (f.home, f.away)
        )
        assert set(weekends.values()) == {1}, championship


def test_rounds_follow_one_another(pools):
    for _, _, fixtures in pools:
        times = {}
        for f in fixtures:
            assert times.setdefault(f.round, f.starts_at) == f.starts_at
        assert list(times) == list(range(1, len(times) + 1))
        assert list(times.values()) == sorted(times.values())


def test_two_categories_never_play_at_once(pools):
    starts = {}
    for championship, _, fixtures in pools:
        for f in fixtures:
            assert starts.setdefault(f.starts_at, championship.category) == championship.category
    ordered = sorted(starts)
    assert all(b - a >= timedelta(hours=2) for a, b in zip(ordered, ordered[1:], strict=False))
