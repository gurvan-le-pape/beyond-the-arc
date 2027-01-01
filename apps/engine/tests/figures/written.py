"""A season already written, read from its rows, for the checks that hold whatever was drawn."""

from collections import defaultdict

import psycopg

from engine.season.calendar import Fixture
from engine.season.championships import Championship, Places
from engine.season.players import Player, Registration
from engine.season.pools import Entry
from engine.season.teams import Group, Team
from engine.season.whole_season import Clubs, Season


def connect(address: str) -> psycopg.Connection:
    """To read only. The times of a match are compared by the week and the hour they have in
    France."""
    options = "-c default_transaction_read_only=on -c timezone=Europe/Paris"
    return psycopg.connect(address, options=options)


def read(address: str) -> tuple[Clubs, Season]:
    """The only season there, and the clubs of the departments it was made for."""
    with connect(address) as connection:
        years = [year for (year,) in connection.execute("SELECT year FROM seasons")]
        if len(years) != 1:
            raise RuntimeError(f"These checks read a first season, alone. Found: {sorted(years)}.")
        entries = {
            id_: (pool_id, Entry(club_id, number))
            for id_, pool_id, club_id, number in connection.execute(
                "SELECT id, pool_id, club_id, number FROM teams ORDER BY id"
            )
        }
        teams, without_team = _teams(connection)
        return _clubs(connection), Season(
            years[0], _calendar(connection, entries), teams, without_team
        )


def _clubs(connection: psycopg.Connection) -> Clubs:
    rows = connection.execute(
        """SELECT clubs.id, committee_id, league_id
        FROM clubs JOIN committees ON committees.id = committee_id
        WHERE committee_id IN (
          SELECT committee_id FROM registrations JOIN clubs ON clubs.id = club_id)"""
    ).fetchall()
    return Clubs({club: committee for club, committee, _ in rows}, {c: league for _, c, league in rows})


def _teams(connection: psycopg.Connection) -> tuple[list[Team], list[Registration]]:
    teams, without_team = {}, []
    # From the teams, so that one without a player is seen.
    for id_, *group, number in connection.execute(
        "SELECT id, club_id, gender, category, number FROM teams ORDER BY id"
    ):
        teams[id_] = Team(Group(*group), number, {})
    for team_id, shirt, *player, season, club_id, category, height in connection.execute(
        """SELECT team_id, shirt, players.id, name, players.gender, players.birth_date, position,
          season, club_id, category, height_cm
        FROM registrations JOIN players ON players.id = player_id ORDER BY players.id"""
    ):
        registration = Registration(Player(*player), season, club_id, category, height)
        if team_id is None:
            without_team.append(registration)
        else:
            teams[team_id].players[shirt] = registration
    return list(teams.values()), without_team


def _calendar(
    connection: psycopg.Connection, entries: dict[int, tuple[int, Entry]]
) -> list[tuple[Championship, list[Entry], list[Fixture]]]:
    pools, fixtures, championships = defaultdict(list), defaultdict(list), {}
    for pool_id, entry in entries.values():
        pools[pool_id].append(entry)
    for pool_id, round_, starts_at, home, away in connection.execute(
        "SELECT pool_id, round, starts_at, home_team_id, away_team_id FROM matches ORDER BY round, id"
    ):
        fixtures[pool_id].append(Fixture(round_, starts_at, entries[home][1], entries[away][1]))
    calendar = []
    for id_, *organiser, up, down, pool_id in connection.execute(
        """SELECT championships.id, championships.category, championships.gender, league_id,
          committee_id, division, ARRAY[up_sure, up_shared, up_rivals],
          ARRAY[down_sure, down_shared], pools.id
        FROM championships LEFT JOIN pools ON championship_id = championships.id
        ORDER BY league_id, committee_id, category, gender, division, letter"""
    ):
        if id_ not in championships:
            championships[id_] = Championship(*organiser, [], Places(*up), Places(*down))
        championships[id_].pools.append(pools[pool_id])
        calendar.append((championships[id_], pools[pool_id], fixtures[pool_id]))
    return calendar
