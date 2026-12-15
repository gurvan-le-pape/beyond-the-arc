"""
Which leagues get a season: every one, or those SEASON_LEAGUE_IDS lists. A mistake in it
must stop the scheduler before any league is set up.
"""

from unittest.mock import MagicMock

import pytest

from generation import season_generator


@pytest.fixture
def set_up(monkeypatch):
    """The leagues setup_season sets up, in order, out of 1, 2, 5 and 13."""
    leagues = []
    teams = season_generator.team_repository
    monkeypatch.setattr(teams, "fetch_league_ids", lambda _cursor: [1, 2, 5, 13])
    monkeypatch.setattr(teams, "league_has_teams", lambda _cursor, _league, _season: False)
    monkeypatch.setattr(season_generator, "setup_league", leagues.append)
    monkeypatch.setattr(season_generator.connection, "get_pool", lambda: MagicMock())
    monkeypatch.delenv("SEASON_LEAGUE_IDS", raising=False)
    return leagues


def test_every_league_gets_a_season_when_the_setting_is_absent(set_up):
    season_generator.setup_season()
    assert set_up == [1, 2, 5, 13]


@pytest.mark.parametrize(
    ("setting", "expected"),
    [("5", [5]), ("5,2", [2, 5]), (" 5, 2 ", [2, 5]), ("13,13", [13])],
)
def test_only_the_listed_leagues_get_a_season(set_up, monkeypatch, setting, expected):
    monkeypatch.setenv("SEASON_LEAGUE_IDS", setting)
    season_generator.setup_season()
    assert set_up == expected


@pytest.mark.parametrize("setting", ["", " ", "5,", "corse", "5;2", "5,99"])
def test_a_mistake_in_the_setting_stops_before_any_league(set_up, monkeypatch, setting):
    monkeypatch.setenv("SEASON_LEAGUE_IDS", setting)
    with pytest.raises(ValueError, match="SEASON_LEAGUE_IDS"):
        season_generator.setup_season()
    assert set_up == []
