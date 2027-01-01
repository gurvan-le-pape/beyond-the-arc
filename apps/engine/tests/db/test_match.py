"""The `match` command on a season of two small departments, as the engine's role."""

import contextlib
import os
import socket
import threading
import time
from datetime import timedelta
from random import Random

import pytest
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from engine.match import lock, starts, storage
from engine.season import cloudflare
from engine.season import command as season

PATIENCE = 20
# Nobody is ever missing, or always.
PLAYED, MISSING = 1.0, 0.0


class Always(Random):
    """Draws that always give the same number, and sides in turn."""

    def __init__(self, drawn):
        super().__init__(0)
        self.drawn = drawn
        self.sides = 0

    def random(self):
        return self.drawn

    def choice(self, sides):
        self.sides += 1
        return sides[self.sides % 2]


@pytest.fixture
def owner(clubs, monkeypatch):
    """The owner's connection to a season whose matches are all far ahead. `changes` lists every
    change of a match's state that was committed, and the connection it came by."""
    monkeypatch.setattr(cloudflare, "empty", lambda: None)
    season.run(2026, committees=["04", "05"], national=False, dry_run=False)
    clubs.execute("UPDATE matches SET starts_at = now() + interval '1 day'")
    clubs.execute("""
        CREATE TABLE changes (match_id integer, was text, became text, pid integer);
        CREATE FUNCTION keep_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
        BEGIN
          INSERT INTO changes VALUES (NEW.id, OLD.status, NEW.status, pg_backend_pid());
          RETURN NULL;
        END $$;
        CREATE TRIGGER changes AFTER UPDATE OF status ON matches
          FOR EACH ROW EXECUTE FUNCTION keep_change()""")
    return clubs


def make_due(owner, *ids, ago="10 seconds"):
    owner.execute(
        "UPDATE matches SET starts_at = now() - %s::interval WHERE id = ANY(%s)", (ago, list(ids))
    )


def rows(owner, query):
    return owner.execute(query).fetchall()


def states(owner, *ids):
    return dict(
        owner.execute("SELECT id, status FROM matches WHERE id = ANY(%s)", (list(ids),)).fetchall()
    )


def wait_until(true, engine=None):
    deadline = time.monotonic() + PATIENCE
    while not true():
        if time.monotonic() > deadline or (engine and engine.process.poll() is not None):
            raise AssertionError(f"it never came: {engine.stop() if engine else ''}")
        time.sleep(0.02)


def holder(owner):
    """The connection that holds the lock, if one does."""
    found = owner.execute(
        "SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND objid = %s AND granted"
        " AND database = (SELECT oid FROM pg_database WHERE datname = current_database())",
        (lock.KEY,),
    ).fetchone()
    return found and found[0]


# What is due


def test_a_match_is_due_from_one_second_after_its_time_to_three_hours(owner):
    make_due(owner, 1)
    [(starts_at,)] = rows(owner, "SELECT starts_at FROM matches WHERE id = 1")
    instant = timedelta(microseconds=1)

    def due(after):
        with lock.connect() as engine:
            return [match.id for match in storage.due(engine, starts_at + after)]

    first, last = timedelta(seconds=1), timedelta(hours=3)
    assert due(first - instant) == []
    assert due(first) == [1]
    assert due(last - instant) == [1]
    assert due(last) == []


def test_only_scheduled_matches_start_the_earliest_first_with_their_level(owner):
    make_due(owner, 1, 2, 3, 4)
    make_due(owner, 4, ago="1 minute")
    owner.execute("UPDATE matches SET status = 'live' WHERE id = 1")
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 2")

    levels = dict(rows(owner, """
        SELECT m.id, CASE WHEN committee_id IS NULL THEN 'regional' ELSE 'departmental' END
        FROM matches m JOIN pools p ON p.id = pool_id JOIN championships c ON c.id = championship_id"""))
    with lock.connect() as engine:
        due = storage.due(engine, storage.now(engine))
    assert due == [(4, levels[4]), (3, levels[3])]


# What is written


def test_a_match_that_is_played_becomes_live_once(owner):
    make_due(owner, 1, 2)
    with lock.connect() as engine:
        for _ in range(3):
            starts.start_due(engine, Always(PLAYED))

    assert rows(owner, "SELECT match_id, was, became FROM changes ORDER BY 1") == [
        (1, "scheduled", "live"), (2, "scheduled", "live"),
    ]
    assert rows(owner, "SELECT count(*) FROM matches WHERE status <> 'scheduled'") == [(2,)]


def test_a_forfeit_is_20_0_against_the_team_missing_and_nothing_else(owner):
    make_due(owner, 1, 2)
    with lock.connect() as engine:
        starts.start_due(engine, Always(MISSING))

    # The first draw says `away`, the second `home`.
    assert rows(owner, """
        SELECT id, status, home_score, away_score, home_periods, away_periods
        FROM matches WHERE id <= 2 ORDER BY id""") == [
        (1, "forfeit", 20, 0, [], []), (2, "forfeit", 0, 20, [], []),
    ]
    for table in ("live_matches", "live_plays", "match_plays", "player_match_statistics"):
        assert rows(owner, f"SELECT count(*) FROM {table}") == [(0,)]


def test_a_match_too_late_to_start_is_left_as_it_is_and_counted(owner):
    make_due(owner, 1, ago="4 hours")
    with lock.connect() as engine:
        starts.start_due(engine, Always(PLAYED))
        counted = storage.counts(engine, storage.now(engine))

    assert states(owner, 1) == {1: "scheduled"}
    assert counted == (0, 1)


def test_a_match_that_left_scheduled_meanwhile_undoes_the_whole_start(owner, monkeypatch):
    make_due(owner, 1, 2)
    due = storage.due

    def then_changed(connection, at):
        found = due(connection, at)
        owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 2")
        return found

    monkeypatch.setattr(storage, "due", then_changed)
    chance = Always(PLAYED)
    with lock.connect() as engine, pytest.raises(RuntimeError, match="2 matches to start, 1 of them"):
        starts.start_due(engine, chance)
    assert states(owner, 1, 2) == {1: "scheduled", 2: "no_result"}


# Two engines, each a process of its own

FAST = "from engine.match import command\ncommand.TICK_SECONDS = 0.1\n"
# No forfeit, whatever is drawn.
NO_FORFEIT = (
    "from engine.shared import settings\n"
    "settings.FORFEIT_ODDS.update(dict.fromkeys(settings.FORFEIT_ODDS, 0))\n"
)
# Says it is in the middle of its write, and goes on with it two seconds later.
HALFWAY = (
    "import time\n"
    "from engine.match import storage\n"
    "start = storage.start\n"
    "def halfway(connection, ids):\n"
    "    start(connection, ids)\n"
    "    print('halfway', flush=True)\n"
    "    time.sleep(2)\n"
    "    print('goes on', flush=True)\n"
    "storage.start = halfway\n"
)


def test_a_second_engine_waits_for_the_first_then_plays(owner, start):
    first = start("match", NO_FORFEIT + FAST)
    wait_until(lambda: holder(owner), first)
    first_pid = holder(owner)
    second = start("match", NO_FORFEIT + FAST)
    second.wait_until_up()

    make_due(owner, 1)
    wait_until(lambda: states(owner, 1) == {1: "live"}, first)
    # Ten of its turns.
    time.sleep(1)
    assert holder(owner) == first_pid
    assert second.get("/health")[0] == 200
    assert first.stop()[0] == 0

    make_due(owner, 2)
    wait_until(lambda: states(owner, 2) == {2: "live"}, second)
    code, logs = second.stop()
    assert code == 0
    assert logs.count("another engine is playing") == 1
    [(one, by_first), (two, by_second)] = rows(owner, "SELECT match_id, pid FROM changes ORDER BY 1")
    assert (one, two) == (1, 2)
    assert by_first == first_pid != by_second


def test_an_engine_cut_in_the_middle_of_a_write_leaves_everything_to_the_next(owner, start, sentry):
    make_due(owner, 1, 2, 3)
    first = start("match", NO_FORFEIT + FAST + HALFWAY)
    assert first.process.stdout.readline() == "halfway\n"
    first_pid = holder(owner)
    second = start("match", NO_FORFEIT + FAST)
    second.wait_until_up()
    assert states(owner, 1, 2, 3) == dict.fromkeys((1, 2, 3), "scheduled")

    owner.execute("SELECT pg_terminate_backend(%s, 5000)", (first_pid,))
    wait_until(lambda: set(states(owner, 1, 2, 3).values()) == {"live"}, second)
    second_pid = holder(owner)
    # The first tries to go on with its write, then asks for the lock again.
    assert first.process.stdout.readline() == "goes on\n"
    make_due(owner, 4)
    wait_until(lambda: states(owner, 4) == {4: "live"}, second)
    time.sleep(1)

    assert holder(owner) == second_pid != first_pid
    assert rows(owner, "SELECT match_id, became, pid FROM changes ORDER BY 1") == [
        (id_, "live", second_pid) for id_ in (1, 2, 3, 4)
    ]
    code, logs = first.stop()
    assert code == 0
    assert "the database cannot be reached" in logs
    assert "another engine is playing" in logs
    assert len(sentry.received) == 1
    assert second.stop()[0] == 0


def test_a_connection_lost_at_every_turn_is_reported_once(owner, start, sentry):
    engine = start(
        "match",
        FAST + "from engine.match import lock\n"
        "def lost(*_):\n"
        "    raise lock.ConnectionLost\n"
        "command.start_due = lost\n",
    )
    engine.wait_until_up()
    time.sleep(1.5)

    assert engine.get("/health")[0] == 503
    code, logs = engine.stop()
    assert code == 0
    assert logs.count("this engine plays") > 2
    assert len(sentry.received) == 1


class Relay:
    """Between an engine and the database. It loses the answer to the first commit that changed
    a row, and cuts the connection there."""

    def __init__(self, address):
        server = conninfo_to_dict(address)
        self.to = (server["host"], int(server.get("port", 5432)))
        self.listener = socket.create_server(("127.0.0.1", 0))
        self.address = make_conninfo(
            address, host="127.0.0.1", port=self.listener.getsockname()[1], sslmode="disable"
        )
        self.lost = threading.Event()
        threading.Thread(target=self._accept, daemon=True).start()

    def _accept(self):
        while True:
            try:
                engine, _ = self.listener.accept()
            except OSError:
                return
            database = socket.create_connection(self.to)
            for source, target, answers in ((engine, database, False), (database, engine, True)):
                threading.Thread(target=self._pass, args=(source, target, answers), daemon=True).start()

    def _pass(self, source, target, answers):
        changed = False
        with contextlib.suppress(OSError):
            while data := source.recv(65536):
                if answers and not self.lost.is_set():
                    # As PostgreSQL says them: what a statement did, then that it is committed.
                    changed = changed or b"UPDATE " in data
                    if changed and b"COMMIT\0" in data:
                        self.lost.set()
                        break
                target.sendall(data)
        for side in (source, target):
            with contextlib.suppress(OSError):
                side.shutdown(socket.SHUT_RDWR)


def test_a_commit_whose_answer_is_lost_is_not_done_again(owner, start, monkeypatch):
    relay = Relay(os.environ["DATABASE_URL"])
    monkeypatch.setenv("DATABASE_URL", relay.address)
    half = NO_FORFEIT.replace("FORFEIT_ODDS, 0)", "FORFEIT_ODDS, 0.5)")
    first = list(range(1, 41))
    make_due(owner, *first)
    engine = start("match", half + FAST)
    wait_until(relay.lost.is_set, engine)
    committed = states(owner, *first)
    assert set(committed.values()) == {"live", "forfeit"}

    # The engine is back, and plays what comes next.
    make_due(owner, 41)
    wait_until(lambda: states(owner, 41) != {41: "scheduled"}, engine)
    code, logs = engine.stop()

    assert code == 0
    assert logs.count("the database cannot be reached") == 1
    assert logs.count("this engine plays") == 2
    assert states(owner, *first) == committed
    assert rows(owner, "SELECT match_id, was FROM changes ORDER BY 1") == [
        (id_, "scheduled") for id_ in [*first, 41]
    ]
