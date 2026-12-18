"""
The live engine (ADR 0008) against a real PostgreSQL. Each test drives the
engine with explicit instants instead of the database's clock, so a whole
match plays in a few dozen ticks.
"""

import random
from datetime import datetime, timedelta

import pytest
from prometheus_client import REGISTRY

import engine as engine_module
from engine import LIVE_WINDOW, Engine, seconds_until

KICKOFF = datetime.fromisoformat("2099-01-02T15:00:00+00:00")
POSITIONS = ["PG", "SG", "SF", "PF", "C"]


@pytest.fixture
def rosters(connect, pool):
    """Twelve players on each of the pool's first two teams; the pool fixture removes them with the teams."""
    conn = connect()
    with conn.cursor() as cursor:
        for team in pool.team_ids[:2]:
            cursor.executemany(
                """
                INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
                VALUES (%s, %s, %s, 190, 85, '2005-01-01', %s)
                """,
                [(f"Engine {team} {n}", n, POSITIONS[n % 5], team) for n in range(12)],
            )
    conn.commit()


@pytest.fixture
def engine(connect, rosters, monkeypatch):
    """An engine on its own autocommit connection, with no match forfeited."""
    monkeypatch.setattr(engine_module, "draw_forfeit", lambda level: None)
    random.seed(11)
    return Engine(connect_autocommit(connect))


def connect_autocommit(connect):
    conn = connect()
    conn.autocommit = True
    return conn


def row(conn, match_id):
    with conn.cursor() as cursor:
        cursor.execute(
            "SELECT status, home_team_score, away_team_score, forfeit, box_score <> '{}'::jsonb FROM matches WHERE id = %s",
            (match_id,),
        )
        result = cursor.fetchone()
    conn.commit()
    return result


def events(conn, match_id):
    with conn.cursor() as cursor:
        cursor.execute(
            "SELECT event_type, occurred_at, inserted_at FROM match_events WHERE match_id = %s ORDER BY occurred_at, id",
            (match_id,),
        )
        result = cursor.fetchall()
    conn.commit()
    return result


def play_until_done(engine, conn, match_id, start, step=timedelta(seconds=30)):
    now = start
    for _ in range(1000):
        engine.tick(now)
        if row(conn, match_id)[0] != "live":
            return now
        now += step
    raise AssertionError("the match never ended")


def test_a_due_match_tips_off_and_writes_nothing_ahead_of_now(engine, connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, KICKOFF.isoformat())
    now = KICKOFF + timedelta(seconds=20)

    report = engine.tick(now)

    assert report.tipped_off == 1
    assert row(conn, match_id)[0] == "live"
    written = events(conn, match_id)
    assert written[0][0] == "tip_off"
    assert all(occurred <= inserted == now for _, occurred, inserted in written)


def test_a_match_plays_to_its_final_whistle_and_is_completed_from_its_stored_events(engine, connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, KICKOFF.isoformat())

    ended = play_until_done(engine, conn, match_id, KICKOFF)

    status, home, away, forfeit, has_box_score = row(conn, match_id)
    assert (status, forfeit, has_box_score) == ("completed", False, True)
    assert home != away
    written = events(conn, match_id)
    assert written[-1][0] == "quarter_end"
    # About an amateur match's length of wall time, played tick by tick.
    assert timedelta(minutes=70) < ended - KICKOFF < timedelta(minutes=130)
    assert all(occurred <= inserted for _, occurred, inserted in written)
    assert match_id not in engine.running


def test_a_restarted_engine_resumes_a_live_match_paused_for_its_downtime(engine, connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, KICKOFF.isoformat())
    for minute in range(1, 21):
        engine.tick(KICKOFF + timedelta(minutes=minute))
    before = len(events(conn, match_id))
    restart = KICKOFF + timedelta(minutes=50)

    second = Engine(connect_autocommit(connect))
    assert second.resume(restart) == 1
    play_until_done(second, conn, match_id, restart + timedelta(seconds=5))

    written = events(conn, match_id)
    assert row(conn, match_id)[0] == "completed"
    # Nothing was played while the engine was down.
    gap = [occurred for _, occurred, _ in written[before:]]
    assert min(gap) >= restart - timedelta(seconds=1)
    assert all(occurred < KICKOFF + timedelta(minutes=20) for _, occurred, _ in written[:before])


def test_a_long_overdue_match_is_played_whole_in_one_tick(engine, connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, KICKOFF.isoformat())
    now = KICKOFF + LIVE_WINDOW + timedelta(hours=1)

    engine.tick(now)

    assert row(conn, match_id)[0] == "completed"
    written = events(conn, match_id)
    assert written[0][1] == KICKOFF
    assert all(inserted == now for _, _, inserted in written)


def test_a_match_due_during_an_outage_tips_off_late(engine, connect, insert_matches):
    conn = connect()
    [match_id] = insert_matches(conn, KICKOFF.isoformat())
    now = KICKOFF + timedelta(minutes=30)

    engine.tick(now)
    engine.tick(now + timedelta(seconds=5))

    tip_off = events(conn, match_id)[0]
    assert tip_off[0] == "tip_off"
    assert now - timedelta(seconds=2) <= tip_off[1] <= now


def test_a_forfeit_is_recorded_at_tip_off(engine, connect, insert_matches, monkeypatch):
    monkeypatch.setattr(engine_module, "draw_forfeit", lambda level: "home")
    conn = connect()
    [match_id] = insert_matches(conn, KICKOFF.isoformat())

    engine.tick(KICKOFF + timedelta(seconds=10))

    assert row(conn, match_id)[:4] == ("completed", 0, 20, True)
    assert events(conn, match_id) == []


def test_a_match_that_cannot_be_written_fails_alone(engine, connect, insert_matches, monkeypatch):
    conn = connect()
    good, bad = insert_matches(conn, KICKOFF.isoformat(), count=2)
    engine.tick(KICKOFF)
    real_advance = engine_module.LiveMatch.advance

    def advance(self, until):
        new = real_advance(self, until)
        if self is engine.running[bad].play and new:
            # A clock the database rejects.
            new[-1].clock_seconds = -1
        return new

    monkeypatch.setattr(engine_module.LiveMatch, "advance", advance)
    report = engine.tick(KICKOFF + timedelta(minutes=2))

    assert report.failed == [bad]
    assert row(conn, bad)[0] == "failed"
    assert row(conn, good)[0] == "live"
    assert events(conn, good)
    assert bad not in engine.running and good in engine.running


def test_only_one_engine_holds_the_lock(connect):
    first, second = Engine(connect_autocommit(connect)), Engine(connect_autocommit(connect))

    assert first.try_lock()
    assert not second.try_lock()


def test_an_advance_never_reaches_the_second_it_is_written_in():
    base = datetime.fromisoformat("2099-01-01T00:00:00+00:00")
    now = base + timedelta(seconds=100, milliseconds=300)
    # Events of wall second 99 are dated 99.000–99.999 s after `base`: before `now`.
    assert seconds_until(now, base) == 99
    assert seconds_until(base + timedelta(seconds=100), base) == 99


def metric(name, **labels):
    return REGISTRY.get_sample_value(name, labels) or 0


def test_a_tick_reports_its_matches_and_events(engine, connect, insert_matches):
    conn = connect()
    insert_matches(conn, KICKOFF.isoformat(), count=2)
    written = metric("engine_events_written_total")

    engine.tick(KICKOFF + timedelta(minutes=3))

    assert metric("engine_live_matches") == 2
    assert metric("engine_events_written_total") - written == sum(
        len(events(conn, match_id)) for match_id in engine.running
    )
    assert metric("engine_silent_matches") == 0


def test_a_match_with_no_event_for_twenty_minutes_is_reported_silent(engine, connect, insert_matches):
    conn = connect()
    insert_matches(conn, KICKOFF.isoformat())
    engine.tick(KICKOFF + timedelta(minutes=3))
    [running] = engine.running.values()
    # Stuck: ticks run, the match produces nothing.
    running.play.advance = lambda until: []

    engine.tick(KICKOFF + timedelta(minutes=30))

    assert metric("engine_silent_matches") == 1


def test_the_lock_is_reported(connect):
    first, second = Engine(connect_autocommit(connect)), Engine(connect_autocommit(connect))

    first.try_lock()
    assert metric("engine_lock_held") == 1
    second.try_lock()
    assert metric("engine_lock_held") == 0
