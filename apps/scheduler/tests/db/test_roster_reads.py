"""
fetch_players_for_teams against a real PostgreSQL: the roster the simulator
plays a match with.
"""

from db.repositories import team_repository
from records import Player


def test_a_team_s_roster_is_its_own_players_as_id_and_position(connect, pool):
    team, other_team = pool.team_ids[:2]
    conn = connect()
    with conn.cursor() as cursor:
        cursor.execute(
            """
            INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
            VALUES ('Rosterfix Ana', 4, 'PG', 180, 75, '2008-01-01', %(team)s),
                   ('Rosterfix Bo', 9, 'C', 205, 100, '2008-01-01', %(team)s),
                   ('Rosterfix Cy', 7, 'SF', 195, 88, '2008-01-01', %(other)s)
            RETURNING id, position, team_id
            """,
            {"team": team, "other": other_team},
        )
        inserted = cursor.fetchall()
    conn.commit()

    with conn.cursor() as cursor:
        roster = team_repository.fetch_players_for_teams(cursor, [team])[team]

    own = [Player(pid, position) for pid, position, team_id in inserted if team_id == team]
    assert sorted(roster) == sorted(own)
