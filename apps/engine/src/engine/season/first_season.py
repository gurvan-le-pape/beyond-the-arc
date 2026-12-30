"""How the first season is made, from the clubs alone."""

from engine.season.first_draw import first_ladders
from engine.season.players import first_registrations
from engine.season.teams import make_teams
from engine.season.whole_season import Clubs, Season, calendar_of, those_that_play


def first_season(clubs: Clubs, year: int, *, national: bool = True) -> Season:
    """The same clubs and year give the same season, so that a trial shows what the real
    command then writes."""
    registrations = first_registrations(clubs.committee_of, year)
    made, without_team = make_teams(registrations, clubs.committee_of, year)
    ladders, left_out = first_ladders(
        made, clubs.committee_of, clubs.league_of, year, national=national
    )
    playing, homeless = those_that_play(made, left_out)
    calendar = calendar_of(ladders, clubs, year)
    return Season(year, calendar, playing, without_team + homeless)
