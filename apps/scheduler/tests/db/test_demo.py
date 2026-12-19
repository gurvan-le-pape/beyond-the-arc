"""The demo command brings a pool's next matchday forward, and nothing else."""

from datetime import UTC, datetime, timedelta

import pytest

import demo


@pytest.fixture
def matchdays(connect, pool, scheduler_pool):
    """
    Adds matches between the pool's teams (U18 male) on the matchdays given, each a
    (matchday, status, days from now) triple, and returns {matchday: [match ids]}.
    """
    conn = connect()

    def add(*rows) -> dict[int, list[int]]:
        ids: dict[int, list[int]] = {}
        now = datetime.now(UTC)
        with conn.cursor() as cursor:
            for matchday, status, days in rows:
                completed = status == "completed"
                score = 70 if completed else None
                for home, away in ((0, 1), (2, 3)):
                    cursor.execute(
                        """
                        INSERT INTO matches (matchday, starts_at, home_team_id, away_team_id, status,
                                             home_team_score, away_team_score, box_score)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING id
                        """,
                        (
                            matchday,
                            now + timedelta(days=days),
                            pool.team_ids[home],
                            pool.team_ids[away],
                            status,
                            score,
                            score and score - 1,  # a result, and no draw
                            "{}" if completed else None,
                        ),
                    )
                    ids.setdefault(matchday, []).append(cursor.fetchone()[0])
        conn.commit()
        return ids

    return add


def kickoffs(connect, ids):
    with connect().cursor() as cursor:
        cursor.execute("SELECT starts_at FROM matches WHERE id = ANY(%s)", (ids,))
        return [row[0] for row in cursor.fetchall()]


def test_the_next_matchday_kicks_off_in_the_minute_after_next(connect, matchdays):
    ids = matchdays((1, "completed", -6), (2, "scheduled", 1), (3, "scheduled", 8))
    later = kickoffs(connect, ids[3])

    moved = demo.bring_matchday_forward("U18", "male")

    assert (moved.matchday, sorted(moved.match_ids)) == (2, sorted(ids[2]))
    now = datetime.now(UTC)
    for kickoff in kickoffs(connect, ids[2]):
        assert now < kickoff <= now + timedelta(minutes=2)
        assert kickoff.second == 0
    assert kickoffs(connect, ids[3]) == later


@pytest.mark.parametrize(
    "rows",
    [
        # An earlier match still being played, or failed.
        [(1, "live", 0), (2, "scheduled", 1)],
        [(1, "failed", -6), (2, "scheduled", 1)],
        # The next matchday is already due: the scheduler plays it anyway.
        [(1, "scheduled", -1)],
    ],
)
def test_a_pool_that_cannot_play_its_next_matchday_now_is_left_alone(connect, matchdays, rows):
    ids = matchdays(*rows)
    before = {matchday: kickoffs(connect, match_ids) for matchday, match_ids in ids.items()}

    assert demo.bring_matchday_forward("U18", "male") is None
    assert {matchday: kickoffs(connect, match_ids) for matchday, match_ids in ids.items()} == before


def test_only_the_category_and_gender_asked_for(matchdays):
    matchdays((1, "scheduled", 1))

    assert demo.bring_matchday_forward("U18", "female") is None
    assert demo.bring_matchday_forward("Seniors", "male") is None
