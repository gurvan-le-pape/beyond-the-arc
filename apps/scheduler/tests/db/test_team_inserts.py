"""
insert_teams against a real PostgreSQL: one INSERT per row through
executemany, each id read back by stepping through the result sets.
"""

from db.repositories import team_repository


def test_every_team_comes_back_with_its_id_in_row_order(connect, pool):
    conn = connect()
    with conn.cursor() as cursor:
        cursor.execute("SELECT id FROM clubs ORDER BY id DESC LIMIT 12")
        club_ids = [row[0] for row in cursor.fetchall()]
        rows = [(pool.pool_id, club_id, number) for number, club_id in enumerate(club_ids, 1)]

        ids = team_repository.insert_teams(cursor, rows)

        cursor.execute(
            "SELECT id, pool_id, club_id, number FROM teams WHERE id = ANY(%s)", (ids,)
        )
        stored = {row[0]: row[1:] for row in cursor.fetchall()}
    conn.commit()

    assert len(ids) == len(rows)
    assert [stored[team_id] for team_id in ids] == rows


def test_no_rows_insert_nothing(connect, pool):
    conn = connect()
    with conn.cursor() as cursor:
        assert team_repository.insert_teams(cursor, []) == []
        cursor.execute("SELECT count(*) FROM teams WHERE pool_id = %s", (pool.pool_id,))
        assert cursor.fetchone()[0] == len(pool.team_ids)
