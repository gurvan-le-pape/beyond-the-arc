"""The `match` command on a season of two small departments, as the engine's role."""

import contextlib
import json
import os
import socket
import threading
import time
from datetime import timedelta
from itertools import groupby
from random import Random

import psycopg
import pytest
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from engine.match import live, lock, notes, storage
from engine.match.turns import Turns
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
    assert [(match.id, match.level) for match in due] == [(4, levels[4]), (3, levels[3])]


# What is written


def test_a_match_that_is_played_becomes_live_once(owner):
    make_due(owner, 1, 2)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        for _ in range(3):
            turns.take()

    assert rows(owner, "SELECT match_id, was, became FROM changes ORDER BY 1") == [
        (1, "scheduled", "live"), (2, "scheduled", "live"),
    ]
    assert rows(owner, "SELECT count(*) FROM matches WHERE status <> 'scheduled'") == [(2,)]


def test_a_forfeit_is_20_0_against_the_team_missing_and_nothing_else(owner):
    make_due(owner, 1, 2)
    with lock.connect() as engine:
        Turns(engine, Always(MISSING)).take()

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
        Turns(engine, Always(PLAYED)).take()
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
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        with pytest.raises(RuntimeError, match="2 matches to start, 1 of them"):
            turns.take()
    assert states(owner, 1, 2) == {1: "scheduled", 2: "no_result"}


# What is written of a match being played


@pytest.fixture
def clock(monkeypatch):
    """The time the engine reads, moved by the test, and never ahead of the real one: the
    database refuses a play that has not happened. No match is late for it."""
    monkeypatch.setattr(live, "LATE_SECONDS", 10**6)

    class Clock:
        now = None

        def after(self, seconds):
            self.now += timedelta(seconds=seconds)

    clock = Clock()
    monkeypatch.setattr(storage, "now", lambda _: clock.now)
    return clock


def begun(owner, clock, *ids):
    """These matches began two hours and a half ago, and the engine's clock with them."""
    make_due(owner, *ids, ago="150 minutes")
    [(clock.now,)] = rows(owner, "SELECT min(starts_at) FROM matches WHERE starts_at < now()")


def row(owner, match_id):
    return owner.execute(
        f"SELECT {', '.join(storage.Saved._fields)} FROM live_matches WHERE match_id = %s", (match_id,)
    ).fetchone()


def check_every_live_match(owner):
    """Its plays are numbered from 1 without a hole, as many as the notes say, the score after
    the last one is the row's, and none is dated after it was written."""
    saved = rows(owner, """
        SELECT match_id, (engine_notes ->> 'plays')::integer, home_score, away_score
        FROM live_matches ORDER BY match_id""")
    assert [(id_,) for id_, *_ in saved] == rows(
        owner, "SELECT id FROM matches WHERE status = 'live' ORDER BY id"
    )
    plays = {
        id_: list(of)
        for id_, of in groupby(
            rows(owner, """
                SELECT match_id, number, home_score, away_score, occurred_at, written_at
                FROM live_plays ORDER BY match_id, number"""),
            key=lambda play: play[0],
        )
    }
    for id_, count, *score in saved:
        of = plays.pop(id_)
        assert [number for _, number, *_ in of] == list(range(1, count + 1))
        assert list(of[-1][2:4]) == score
        dates = [play[4] for play in of]
        assert dates == sorted(set(dates))
        assert all(play[4] <= play[5] for play in of)
    assert not plays


def test_a_match_starts_with_its_row_and_its_tip_off_in_the_same_commit(owner):
    make_due(owner, 1, 2)
    with lock.connect() as engine:
        Turns(engine, Always(PLAYED)).take()

    check_every_live_match(owner)
    assert rows(owner, """
        SELECT match_id, kind, period, clock_seconds, occurred_at = starts_at
        FROM live_plays JOIN matches ON id = match_id WHERE number = 1 ORDER BY 1""") == [
        (1, "tip_off", 1, 600, True), (2, "tip_off", 1, 600, True),
    ]
    assert rows(owner, "SELECT DISTINCT cardinality(on_court) FROM live_matches") == [(10,)]


def test_a_whole_match_is_written_as_it_was_played(owner, clock, monkeypatch):
    begun(owner, clock, 1)
    written = []
    write_plays = storage.write_plays

    def noted(connection, plays):
        written.extend(plays)
        write_plays(connection, plays)

    monkeypatch.setattr(storage, "write_plays", noted)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        clock.after(1)
        turns.take()
        while not turns._playing[0].over:
            clock.after(20)
            turns.take()
        ended = row(owner, 1)
        clock.after(60)
        turns.take()

    check_every_live_match(owner)
    # Once over it waits as it is, its plays complete.
    assert row(owner, 1) == ended
    stored = rows(owner, """
        SELECT number, kind, side, player_id, other_player_id, x_cm, y_cm, period, clock_seconds,
          home_score, away_score, occurred_at FROM live_plays ORDER BY number""")
    assert stored == [
        (
            number, play.kind, play.side,
            play.player and play.player.id, play.other and play.other.id,
            *(play.place or (None, None)),
            play.period, play.clock_seconds, play.home_score, play.away_score,
            began_at + timedelta(milliseconds=play.after_ms),
        )
        for _, number, began_at, play in written
    ]
    # Everybody a play names is of one of the two teams.
    assert rows(owner, """
        SELECT count(*) FROM live_plays JOIN matches ON id = match_id
        CROSS JOIN LATERAL (VALUES (player_id), (other_player_id)) AS named (player)
        WHERE player IS NOT NULL AND player NOT IN (
          SELECT r.player_id FROM registrations r WHERE team_id IN (home_team_id, away_team_id))""") == [(0,)]


def test_an_engine_goes_on_from_what_the_last_one_saved(owner, clock):
    begun(owner, clock, 1, 2, 3)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        for _ in range(30):
            clock.after(50)
            turns.take()
    saved = [row(owner, id_) for id_ in (1, 2, 3)]
    [(number, stopped_at)] = rows(owner, "SELECT max(number), max(occurred_at) FROM live_plays WHERE match_id = 1")

    clock.after(1800)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        turns.take()
        assert [row(owner, id_) for id_ in (1, 2, 3)] == saved
        back_at = clock.now
        for _ in range(20):
            clock.after(50)
            turns.take()

    check_every_live_match(owner)
    [(first,)] = rows(
        owner, f"SELECT min(occurred_at) FROM live_plays WHERE match_id = 1 AND number > {number}"
    )
    # Half an hour without an engine, and nothing dated in it.
    assert stopped_at < back_at - timedelta(seconds=1800) < back_at - timedelta(seconds=1) <= first


def test_damaged_notes_stop_the_engine_and_stay_as_they_are(owner, clock):
    begun(owner, clock, 1, 2)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        for _ in range(5):
            clock.after(50)
            turns.take()
    for damage in (
        "engine_notes = json_build_object('plays', 3)",
        "engine_notes_version = 99",
        "clock_seconds = clock_seconds + 1",
    ):
        before = row(owner, 2)
        owner.execute(f"UPDATE live_matches SET {damage} WHERE match_id = 2")
        damaged = [row(owner, 1), row(owner, 2)]
        chance = Always(PLAYED)
        with lock.connect() as engine, pytest.raises(notes.Damaged, match="Match 2 cannot go on"):
            Turns(engine, chance)
        left = [row(owner, 1), row(owner, 2)]
        assert left == damaged
        owner.execute(
            "UPDATE live_matches SET clock_seconds = %s, engine_notes_version = %s, engine_notes = %s::json"
            " WHERE match_id = 2",
            (before[1], before[7], json.dumps(before[8])),
        )
    with lock.connect() as engine:
        Turns(engine, Always(PLAYED))


def test_a_live_match_of_which_nothing_is_saved_stops_the_engine(owner):
    owner.execute("UPDATE matches SET status = 'live' WHERE id = 7")
    chance = Always(PLAYED)
    with lock.connect() as engine, pytest.raises(RuntimeError, match=r"nothing is saved: \[7\]"):
        Turns(engine, chance)


def test_a_live_row_gone_meanwhile_undoes_the_whole_turn(owner, clock):
    begun(owner, clock, 1, 2)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        clock.after(50)
        turns.take()
        owner.execute("DELETE FROM live_matches WHERE match_id = 2")
        before = row(owner, 1)
        clock.after(50)
        with pytest.raises(RuntimeError, match="2 live matches to save, 1 of them"):
            turns.take()
    assert row(owner, 1) == before


def test_the_api_is_told_of_every_turn_that_wrote_and_of_no_other(owner, clock, monkeypatch):
    begun(owner, clock, 1)
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as api, lock.connect() as engine:
        api.execute("LISTEN matches_written")

        def told():
            return [(told.channel, told.payload) for told in api.notifies(timeout=0.3)]

        turns = Turns(engine, Always(PLAYED))
        turns.take()
        assert told() == []
        clock.after(50)
        turns.take()
        assert told() == [("matches_written", "")]
        clock.after(5)
        turns.take()
        assert told() == [("matches_written", "")]

        monkeypatch.setattr(storage, "write_plays", lambda *_: 1 / 0)
        clock.after(5)
        with pytest.raises(ZeroDivisionError):
            turns.take()
        assert told() == []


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


# The same in the middle of the plays of its fourth turn that has some.
HALFWAY_IN_PLAYS = (
    "import time\n"
    "from engine.match import storage\n"
    "write_plays, turns = storage.write_plays, []\n"
    "def halfway(connection, plays):\n"
    "    write_plays(connection, plays)\n"
    "    turns.extend([1] if plays else [])\n"
    "    if len(turns) == 4:\n"
    "        print('halfway', len(plays), flush=True)\n"
    "        time.sleep(2)\n"
    "        print('goes on', flush=True)\n"
    "storage.write_plays = halfway\n"
)


def test_an_engine_cut_while_it_writes_plays_leaves_none_of_them_and_writes_no_more(owner, start):
    owner.execute("""
        CREATE TABLE written (match_id integer, number integer, pid integer, at timestamptz);
        CREATE FUNCTION keep_play() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
        BEGIN
          INSERT INTO written VALUES (NEW.match_id, NEW.number, pg_backend_pid(), clock_timestamp());
          RETURN NULL;
        END $$;
        CREATE TRIGGER written AFTER INSERT ON live_plays
          FOR EACH ROW EXECUTE FUNCTION keep_play()""")
    ids = tuple(range(1, 121))
    make_due(owner, *ids)
    first = start("match", NO_FORFEIT + FAST + HALFWAY_IN_PLAYS)
    halfway, plays_cut = first.process.stdout.readline().split()
    assert halfway == "halfway"
    assert int(plays_cut) > 0
    first_pid = holder(owner)
    second = start("match", NO_FORFEIT + FAST)
    second.wait_until_up()
    committed = [row(owner, id_) for id_ in ids]
    [(plays,)] = rows(owner, "SELECT count(*) FROM live_plays")
    check_every_live_match(owner)

    owner.execute("SELECT pg_terminate_backend(%s, 5000)", (first_pid,))
    [(cut_at,)] = rows(owner, "SELECT clock_timestamp()")
    assert rows(owner, "SELECT count(*) FROM live_plays") == [(plays,)]
    assert first.process.stdout.readline() == "goes on\n"
    wait_until(lambda: rows(owner, "SELECT count(*) FROM live_plays")[0][0] > plays + 20, second)
    # Ten more turns, with the first engine back and waiting.
    time.sleep(1)

    assert holder(owner) not in (None, first_pid)
    check_every_live_match(owner)
    by = rows(owner, "SELECT pid, count(*), max(at) FROM written GROUP BY pid ORDER BY max(at)")
    assert [pid for pid, *_ in by] == [first_pid, holder(owner)]
    assert by[0][1] == plays
    assert by[0][2] < cut_at
    # Each play once, by either, and each match further than where the first had saved it.
    assert rows(owner, "SELECT count(*) - count(DISTINCT (match_id, number)) FROM written") == [(0,)]
    for before, after in zip(committed, [row(owner, id_) for id_ in ids], strict=True):
        assert after[8]["game"]["until"] > before[8]["game"]["until"]
        assert after[8]["plays"] >= before[8]["plays"]
    code, logs = first.stop()
    assert code == 0
    assert "another engine is playing" in logs
    assert second.stop()[0] == 0


def test_a_connection_lost_at_every_turn_is_reported_once(owner, start, sentry):
    engine = start(
        "match",
        FAST + "from engine.match import lock\n"
        "def lost(*_):\n"
        "    raise lock.ConnectionLost\n"
        "command.Turns.take = lost\n",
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
    check_every_live_match(owner)
