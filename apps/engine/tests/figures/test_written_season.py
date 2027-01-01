"""The rows of a first season say what the command worked out. Not read: whether a match is
played, and its score, which change once the season has started."""

import os

import pytest
from written import connect

from engine.season.first_season import first_season
from engine.shared.settings import RULES_VERSION


@pytest.fixture(scope="module")
def pair(written):
    if not written:
        pytest.skip("SEASON_DATABASE_URL names no database")
    clubs, season = written
    national = any(c.league_id is c.committee_id is None for c, _, _ in season.calendar)
    return season, first_season(clubs, season.year, national=national)


def squads(season):
    return {(team.group, team.number): team.players for team in season.teams}


def test_the_same_teams_with_the_same_players_and_shirts(pair):
    written, worked_out = pair

    assert squads(written) == squads(worked_out)
    assert len(written.teams) == len(worked_out.teams)


def test_the_same_players_without_a_team(pair):
    written, worked_out = pair

    assert written.without_team == sorted(worked_out.without_team, key=lambda r: r.player.id)


def calendar(season):
    """Each pool's championship and matches, whatever order they come in."""
    return sorted(
        (
            (c.category, c.gender, c.league_id or 0, c.committee_id or 0, c.division),
            (c.up.sure, c.up.shared, c.up.rivals, c.down.sure, c.down.shared),
            sorted(pool),
            sorted((f.round, f.starts_at, f.home, f.away) for f in fixtures),
        )
        for c, pool, fixtures in season.calendar
    )


def test_the_same_championships_pools_and_matches(pair):
    written, worked_out = pair

    assert calendar(written) == calendar(worked_out)


def test_nothing_is_said_of_a_season_before(pair):
    with connect(os.environ["SEASON_DATABASE_URL"]) as connection:
        seasons = connection.execute("SELECT rules_version, tie_decisions FROM seasons").fetchall()
        reasons = connection.execute("SELECT id FROM teams WHERE reason IS NOT NULL").fetchall()

    assert seasons == [(RULES_VERSION, [])]
    assert reasons == []


def test_the_pools_of_a_championship_are_lettered_from_a(pair):
    with connect(os.environ["SEASON_DATABASE_URL"]) as connection:
        letters = connection.execute(
            "SELECT string_agg(letter, '' ORDER BY letter) FROM pools GROUP BY championship_id"
        ).fetchall()

    assert all("ABCDEFGHIJKLMNOPQRSTUVWXYZ".startswith(of_one) for (of_one,) in letters)
