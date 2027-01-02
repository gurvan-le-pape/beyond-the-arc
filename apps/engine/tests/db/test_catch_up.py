"""The matches of the past, played whole after those being played are written."""

import os
from datetime import timedelta

import psycopg
import pytest
from tests.db.playing import (
    FAST,
    MISSING,
    NO_FORFEIT,
    PLAYED,
    Always,
    holder,
    make_due,
    rows,
    states,
    wait_until,
)

from engine.match import lock, storage
from engine.match.turns import Turns

KEPT = """
    SELECT count(*), count(p.match_id), count(*) FILTER (WHERE EXISTS (
      SELECT FROM player_match_statistics s WHERE s.match_id = m.id))
    FROM matches m LEFT JOIN match_plays p ON p.match_id = id WHERE status = 'finished'"""
NO_LIVE_ROW = "SELECT (SELECT count(*) FROM live_matches) + (SELECT count(*) FROM live_plays)"


def test_a_match_is_of_the_past_from_three_hours(owner):
    make_due(owner, 1)
    [(starts_at,)] = rows(owner, "SELECT starts_at FROM matches WHERE id = 1")
    with lock.connect() as engine:
        for after, ids in ((-1, []), (0, [1])):
            at = starts_at + timedelta(hours=3, microseconds=after)
            assert [match.id for match in storage.late(engine, at, 20)] == ids


def test_the_past_is_played_oldest_first_in_batches_each_match_once_at_its_own_date(owner):
    ids = list(range(1, 51))
    make_due(owner, *ids, ago="2 days")
    make_due(owner, 30, 31, ago="3 days")
    dates = rows(owner, "SELECT id, starts_at FROM matches ORDER BY id")
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        assert turns.take_past() == 20
        assert {id_ for id_, state in states(owner, *ids).items() if state == "finished"} == {
            *range(1, 19), 30, 31,
        }
        assert [turns.take_past() for _ in range(3)] == [20, 10, 0]

    assert rows(owner, KEPT) == [(50, 50, 50)]
    assert rows(owner, NO_LIVE_ROW) == [(0,)]
    # Never live, not even for the time of a transaction.
    assert rows(owner, "SELECT match_id, was, became FROM changes ORDER BY 1") == [
        (id_, "scheduled", "finished") for id_ in ids
    ]
    assert rows(owner, "SELECT id, starts_at FROM matches ORDER BY id") == dates


def test_the_api_is_told_of_a_batch_and_not_of_an_empty_one(owner):
    make_due(owner, 1, ago="2 days")
    with lock.connect() as engine, psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as api:
        api.execute("LISTEN matches_written")
        told, turns = [], Turns(engine, Always(PLAYED))
        for _ in range(2):
            turns.take_past()
            told.append([one.channel for one in api.notifies(timeout=0.3)])
    assert told == [["matches_written"], []]


def test_a_match_of_the_past_can_be_a_forfeit(owner):
    make_due(owner, 1, 2, ago="2 days")
    with lock.connect() as engine:
        assert Turns(engine, Always(MISSING)).take_past() == 2
    assert rows(owner, "SELECT status, home_score, away_score FROM matches WHERE id <= 2 ORDER BY id") == [
        ("forfeit", 20, 0), ("forfeit", 0, 20),
    ]
    assert rows(owner, KEPT) == [(0, 0, 0)]


# A turn of an engine that has time for the past.
WITH_TIME = FAST.replace("0.1", "1") + "command.SECONDS_FOR_A_BATCH = 0.5\n"
# Says it has written a batch, and tries to commit it two seconds later.
HALFWAY_IN_A_BATCH = (
    "import time\n"
    "from engine.match import storage\n"
    "finish = storage.finish\n"
    "def halfway(connection, results, **was):\n"
    "    finish(connection, results, **was)\n"
    "    if results:\n"
    "        print('halfway', flush=True)\n"
    "        time.sleep(2)\n"
    "        print('goes on', flush=True)\n"
    "storage.finish = halfway\n"
)


def test_an_engine_cut_in_the_middle_of_a_batch_leaves_none_half_done(owner, start):
    past = tuple(range(1, 61))
    make_due(owner, *past, ago="2 days")
    make_due(owner, 61)
    first = start("match", NO_FORFEIT + WITH_TIME + HALFWAY_IN_A_BATCH)
    assert first.process.stdout.readline() == "halfway\n"
    first_pid = holder(owner)
    second = start("match", NO_FORFEIT + WITH_TIME)
    second.wait_until_up()
    # The match being played is written already: it does not wait for the past.
    assert states(owner, 61) == {61: "live"}
    assert set(states(owner, *past).values()) == {"scheduled"}

    owner.execute("SELECT pg_terminate_backend(%s, 5000)", (first_pid,))
    assert first.process.stdout.readline() == "goes on\n"
    wait_until(lambda: set(states(owner, *past).values()) == {"finished"}, second)
    assert rows(owner, KEPT) == [(60, 60, 60)]
    assert rows(owner, "SELECT match_id, pid FROM changes WHERE match_id <= 60 ORDER BY 1") == [
        (id_, holder(owner)) for id_ in past
    ]
    assert first.stop()[0] == 0
    code, logs = second.stop()
    assert code == 0
    assert "60 matches of the past are over or" in logs or logs.count("of the past are over") > 1


def test_without_time_left_the_past_waits(owner, start):
    make_due(owner, 1, ago="2 days")
    make_due(owner, 2)
    engine = start("match", NO_FORFEIT + FAST)
    wait_until(lambda: states(owner, 2) == {2: "live"}, engine)
    wait_until(lambda: rows(owner, "SELECT (engine_notes -> 'game' ->> 'until')::int > 12 FROM live_matches") == [(True,)], engine)
    assert states(owner, 1) == {1: "scheduled"}
    code, logs = engine.stop()
    assert code == 0
    assert "1 of the past to play when there is time" in logs


def test_a_fault_in_the_past_does_not_undo_what_was_written_live(owner, start):
    make_due(owner, 1, ago="2 days")
    make_due(owner, 2)
    engine = start(
        "match",
        NO_FORFEIT + WITH_TIME + "from engine.match import moves\nmoves.count_again = lambda *_: 1 / 0\n",
    )
    code, logs = engine.wait()
    assert code != 0
    assert "fails too in a trial: ZeroDivisionError" in logs
    assert states(owner, 1, 2) == {1: "scheduled", 2: "live"}


@pytest.mark.parametrize("state", ["live", "no_result"])
def test_a_match_that_left_scheduled_meanwhile_undoes_the_batch(owner, monkeypatch, state):
    make_due(owner, 1, 2, ago="2 days")
    late = storage.late

    def then_changed(*args):
        found = late(*args)
        owner.execute("UPDATE matches SET status = %s WHERE id = 2", (state,))
        return found

    monkeypatch.setattr(storage, "late", then_changed)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        with pytest.raises(RuntimeError, match="1 of them still scheduled"):
            turns.take_past()
    assert states(owner, 1, 2) == {1: "scheduled", 2: state}
    assert rows(owner, KEPT) == [(0, 0, 0)]
