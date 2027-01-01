"""A match that cannot go on: set aside if the fault is its own, and played again by hand."""

import os
import socket
import time
from random import Random

import psycopg
import pytest
from tests.db.playing import (
    FAST,
    MISSING,
    NO_FORFEIT,
    PLAYED,
    Always,
    begun,
    check_every_live_match,
    everything,
    holder,
    make_due,
    row,
    rows,
    states,
    wait_until,
)

from engine.match import faults, lock, moves, notes, storage
from engine.match.game import Game
from engine.match.turns import Turns

# The database refuses whatever is written of these matches.
REFUSE = """
    CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'planted' USING ERRCODE = 'check_violation'; END $$;
    CREATE TRIGGER planted BEFORE INSERT OR UPDATE ON live_matches
      FOR EACH ROW WHEN (NEW.match_id IN ({})) EXECUTE FUNCTION refuse()"""


def refuse(owner, *ids):
    owner.execute(REFUSE.format(", ".join(map(str, ids))))


def accept(owner):
    owner.execute("DROP FUNCTION refuse CASCADE")


def saved_point(owner, match_id):
    """All that is kept of it, but for its state."""
    kept = everything(owner, match_id)
    del kept["matches"][0]["status"]
    return kept


def played(owner, clock, *ids, turns=20):
    """These matches, in the middle, and the turns of the engine that plays them."""
    begun(owner, clock, *ids)
    engine = lock.connect()
    taking = Turns(engine, Always(PLAYED))
    for _ in range(turns):
        clock.after(20)
        taking.take()
    return engine, taking


def ask(connection, match_id):
    """And leaves the database the time to say it to the engine, which may otherwise hear it one
    turn later."""
    storage.ask_replay(connection, match_id)
    time.sleep(0.2)


@pytest.fixture
def reports(caplog):
    """What is sent to Sentry: the lines logged as errors."""
    return lambda: [line.getMessage() for line in caplog.records if line.levelname == "ERROR"]


def test_a_match_refused_at_61_58_is_set_aside_and_one_replay_finishes_it(owner, clock, reports):
    ids = range(1, 121)
    engine, turns = played(owner, clock, *ids, turns=1)
    at_61_58 = "SELECT match_id FROM live_matches WHERE (home_score, away_score) = (61, 58)"
    while not (found := rows(owner, at_61_58)):
        clock.after(20)
        turns.take()
    it = found[0][0]
    point = saved_point(owner, it)
    others = [id_ for id_, state in states(owner, *ids).items() if state == "live" and id_ != it]
    before = {id_: row(owner, id_) for id_ in others}

    refuse(owner, it)
    clock.after(20)
    turns.take()
    assert states(owner, it) == {it: "no_result"}
    assert saved_point(owner, it) == point
    assert (point["matches"][0]["home_score"], point["match_plays"]) == (None, [])
    # The same turn was written for all the others, and they go on.
    for id_ in others:
        assert row(owner, id_) != before[id_]
    assert len(reports()) == 1
    assert f"Match: {it} cannot go on and is being set aside without a result" in reports()[0]

    # Neither the next turns nor another engine touch it.
    clock.after(20)
    turns.take()
    engine.close()
    accept(owner)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        clock.after(20)
        turns.take()
        assert states(owner, it) == {it: "no_result"}
        assert saved_point(owner, it) == point
        assert len(reports()) == 1

        with lock.connect_to_read() as by_hand:
            assert storage.why_not_replayed(by_hand, it) is None
            ask(by_hand, it)
        turns.take()
        assert states(owner, it) == {it: "live"}
        assert saved_point(owner, it) == point
        while states(owner, it) == {it: "live"}:
            clock.after(20)
            turns.take()
        ended = everything(owner, it)
        assert states(owner, it) == {it: "finished"}
        assert not ended["live_matches"] + ended["live_plays"]
        [[kept]] = ended["match_plays"]
        first = sorted((play for [play] in point["live_plays"]), key=lambda play: play["number"])
        assert kept["kinds"][: len(first)] == [play["kind"] for play in first]
        assert kept["home_scores"][: len(first)] == [play["home_score"] for play in first]
        assert ended["matches"][0]["home_score"] >= 61

        # Once only.
        with lock.connect_to_read() as by_hand:
            assert storage.why_not_replayed(by_hand, it) == "it is finished, not set aside."
            ask(by_hand, it)
        clock.after(20)
        turns.take()
        assert everything(owner, it) == ended
    check_every_live_match(owner)


@pytest.mark.parametrize(
    "step",
    ["advance", "count"],
)
def test_a_match_that_fails_by_itself_is_set_aside(owner, clock, monkeypatch, reports, step):
    engine, turns = played(owner, clock, 1, 2, 3, turns=40)
    failing = turns._playing[1]
    assert failing.match_id == 2
    if step == "advance":
        monkeypatch.setattr(failing, "advance", lambda _: 1 / 0)
    else:
        owner.execute("DELETE FROM live_plays WHERE match_id = 2 AND number = 30")
    while "live" in states(owner, 1, 2, 3).values():
        before = saved_point(owner, 2)
        clock.after(20)
        turns.take()
        if states(owner, 2) == {2: "no_result"} and not reports()[1:]:
            kept = saved_point(owner, 2)
    engine.close()
    assert states(owner, 1, 2, 3) == {1: "finished", 2: "no_result", 3: "finished"}
    assert saved_point(owner, 2) == kept == before
    assert len(reports()) == 1


@pytest.mark.parametrize(
    "damage",
    [
        "UPDATE live_matches SET clock_seconds = clock_seconds + 1 WHERE match_id = 2",
        "DELETE FROM live_matches WHERE match_id = 2",
    ],
)
def test_a_saved_point_that_cannot_be_taken_up_is_left_as_it_is(owner, clock, reports, damage):
    engine, _ = played(owner, clock, 1, 2)
    engine.close()
    owner.execute(damage)
    damaged = saved_point(owner, 2)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        for _ in range(3):
            clock.after(20)
            turns.take()
    assert states(owner, 1, 2) == {1: "live", 2: "no_result"}
    assert saved_point(owner, 2) == damaged
    assert len(reports()) == 1


def test_a_match_alone_is_set_aside_too(owner, clock):
    engine, turns = played(owner, clock, 1)
    refuse(owner, 1)
    clock.after(20)
    turns.take()
    engine.close()
    assert states(owner, 1) == {1: "no_result"}


def test_a_match_that_cannot_start_is_played_from_its_start_once_asked(owner):
    make_due(owner, 1, 2)
    refuse(owner, 2)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        turns.take()
        assert states(owner, 1, 2) == {1: "live", 2: "no_result"}
        accept(owner)
        ask(owner, 2)
        turns.take()
        assert states(owner, 1, 2) == {1: "live", 2: "live"}
        assert rows(owner, "SELECT min(number) FROM live_plays WHERE match_id = 2") == [(1,)]


def test_a_match_of_the_past_is_set_aside_and_the_rest_of_its_batch_is_over(owner):
    make_due(owner, 1, 2, 3, ago="2 days")
    owner.execute("""
        CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'planted' USING ERRCODE = 'check_violation'; END $$;
        CREATE TRIGGER planted BEFORE INSERT ON match_plays
          FOR EACH ROW WHEN (NEW.match_id = 2) EXECUTE FUNCTION refuse()""")
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        assert [turns.take_past() for _ in range(2)] == [3, 0]
        assert states(owner, 1, 2, 3) == {1: "finished", 2: "no_result", 3: "finished"}
        accept(owner)
        ask(owner, 2)
        turns.take()
    assert states(owner, 2) == {2: "finished"}
    assert rows(owner, "SELECT count(*) FROM changes WHERE became = 'live'") == [(0,)]


@pytest.mark.parametrize("ago", ["10 seconds", "2 days"])
def test_a_match_asked_for_again_is_never_lost_by_forfeit(owner, ago):
    """Both teams had come."""
    make_due(owner, 2, ago=ago)
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 2")
    with lock.connect() as engine:
        turns = Turns(engine, Always(MISSING))
        ask(owner, 2)
        turns.take()
    assert states(owner, 2) == {2: "live" if ago == "10 seconds" else "finished"}


@pytest.mark.parametrize("others", ["to come", "none"])
def test_a_match_that_fails_again_stays_as_it_was(owner, clock, reports, others):
    """Even at the end of a season, and without stopping the matches being played."""
    engine, turns = played(owner, clock, 1, 2)
    refuse(owner, 1)
    clock.after(20)
    turns.take()
    if others == "none":
        owner.execute(
            "UPDATE matches SET status = 'forfeit', home_score = 20, away_score = 0 WHERE id > 2"
        )
    before, playing = everything(owner, 1), row(owner, 2)
    ask(owner, 1)
    clock.after(20)
    turns.take()
    engine.close()
    assert everything(owner, 1) == before
    assert row(owner, 2) != playing
    assert rows(owner, "SELECT became FROM changes WHERE match_id = 1") == [("live",), ("no_result",)]
    assert len(reports()) == 2
    assert "Match: 1 met a fault again and stays aside" in reports()[1]


def test_it_is_reported_even_if_the_answer_to_the_commit_is_lost(owner, clock, monkeypatch, reports):
    engine, turns = played(owner, clock, 1, 2)
    write = Turns._write

    def then_cut(*done):
        write(*done)
        raise lock.ConnectionLost

    monkeypatch.setattr(Turns, "_write", then_cut)
    refuse(owner, 1)
    clock.after(20)
    with pytest.raises(lock.ConnectionLost):
        turns.take()
    engine.close()
    assert states(owner, 1, 2) == {1: "no_result", 2: "live"}
    assert len(reports()) == 1


def test_a_team_without_players_does_not_fail_the_trial_of_its_match(owner):
    """Its next match is the last of the season, which is the one tried first."""
    make_due(owner, 1, 2)
    [(team,)] = rows(owner, "SELECT home_team_id FROM matches WHERE id = 1")
    owner.execute("DELETE FROM registrations WHERE team_id = %s", (team,))
    owner.execute(
        "UPDATE matches SET starts_at = now() + interval '9 days'"
        " WHERE id = (SELECT min(id) FROM matches WHERE away_team_id = %s)",
        (team,),
    )
    with lock.connect() as engine:
        Turns(engine, Always(PLAYED)).take()
    assert states(owner, 1, 2) == {1: "no_result", 2: "live"}


# The connection


def cut(connection):
    """At once and without a word, as a network does."""
    with socket.socket(fileno=os.dup(connection.fileno())) as its:
        its.shutdown(socket.SHUT_RDWR)


@pytest.mark.parametrize(
    "before", ["replays_asked", "due", "plays", "without_result", "to_come", "say_replays_failed"]
)
def test_a_connection_cut_at_any_moment_is_a_lost_connection(owner, clock, monkeypatch, before):
    engine, turns = played(owner, clock, 1, 2)
    refuse(owner, 1)
    kept = {id_: everything(owner, id_) for id_ in (1, 2)}
    real = getattr(storage, before)

    def after_a_cut(connection, *values, **named):
        cut(connection)
        return real(connection, *values, **named)

    monkeypatch.setattr(storage, before, after_a_cut)
    clock.after(20)
    with pytest.raises(lock.ConnectionLost):
        turns.take()
    assert {id_: everything(owner, id_) for id_ in (1, 2)} == kept


def test_a_connection_cut_between_two_turns_is_a_lost_connection(owner, clock):
    engine, turns = played(owner, clock, 1)
    cut(engine)
    with pytest.raises(lock.ConnectionLost):
        turns.take()


# Faults that are not one match's


def nothing_moved(owner, turns, before, what):
    with pytest.raises(faults.Shared, match=what):
        turns.take()
    assert {id_: everything(owner, id_) for id_ in before} == before


def test_a_fault_of_every_match_sets_none_aside(owner, clock, monkeypatch):
    engine, turns = played(owner, clock, 1, 2, 3)
    before = {id_: everything(owner, id_) for id_ in (1, 2, 3)}
    clock.after(20)
    monkeypatch.setattr(Game, "advance", lambda *_: 1 / 0)
    nothing_moved(owner, turns, before, "3 matches failed, 1, 2, 3, and match .* fails too in a trial")
    engine.close()


def test_a_fault_of_the_program_met_in_one_match_sets_none_aside(owner, clock, monkeypatch):
    """A release that cannot read its own notes, with one match live."""
    engine, _ = played(owner, clock, 1)
    engine.close()
    before = {1: everything(owner, 1)}

    def misread(*_):
        raise notes.Damaged("planted")

    monkeypatch.setattr(Game, "resume", misread)
    with lock.connect() as engine:
        nothing_moved(owner, Turns(engine, Always(PLAYED)), before, "fails too in a trial")


def test_notes_of_another_release_set_none_aside(owner, clock):
    """Of a few matches, in a release that reads its own notes very well."""
    engine, _ = played(owner, clock, 1, 2, 3, 4)
    engine.close()
    owner.execute("UPDATE live_matches SET engine_notes_version = 99 WHERE match_id < 3")
    before = {id_: everything(owner, id_) for id_ in (1, 2, 3, 4)}
    with lock.connect() as engine:
        nothing_moved(owner, Turns(engine, Always(PLAYED)), before, "cannot read what another saved")


def test_a_table_that_refuses_every_match_sets_none_aside(owner, clock):
    engine, turns = played(owner, clock, 1)
    owner.execute("ALTER TABLE live_matches ADD CONSTRAINT planted CHECK (clock_seconds < 0) NOT VALID")
    before = {1: everything(owner, 1)}
    clock.after(20)
    nothing_moved(owner, turns, before, "fails too in a trial")
    engine.close()


@pytest.mark.parametrize("already", [0, 5])
def test_five_matches_at_most_wait_for_somebody(owner, clock, already):
    ids = tuple(range(1, 13))
    engine, turns = played(owner, clock, *ids, turns=3)
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id BETWEEN 101 AND 100 + %s", (already,))
    refuse(owner, *ids[: 6 - already])
    before = {id_: everything(owner, id_) for id_ in ids}
    clock.after(20)
    nothing_moved(owner, turns, before, f"and {already} have no result: too many")
    engine.close()


def test_five_at_once_are_still_set_aside(owner, clock, reports):
    ids = tuple(range(1, 13))
    engine, turns = played(owner, clock, *ids, turns=3)
    refuse(owner, 1, 2, 6, 7, 12)
    clock.after(20)
    turns.take()
    engine.close()
    assert [id_ for id_, state in states(owner, *ids).items() if state == "no_result"] == [1, 2, 6, 7, 12]
    assert len(reports()) == 5


def test_with_no_other_match_to_try_nothing_is_set_aside(owner, clock):
    engine, turns = played(owner, clock, 1)
    owner.execute("UPDATE matches SET status = 'forfeit', home_score = 20, away_score = 0 WHERE id > 1")
    refuse(owner, 1)
    before = {1: everything(owner, 1)}
    clock.after(20)
    nothing_moved(owner, turns, before, "no other is left to try")
    engine.close()


def test_an_error_that_is_no_refusal_sets_none_aside(owner, clock, monkeypatch):
    engine, turns = played(owner, clock, 1, 2)
    before = {id_: everything(owner, id_) for id_ in (1, 2)}
    clock.after(20)
    monkeypatch.setattr(storage, "write_plays", lambda *_: 1 / 0)
    with pytest.raises(ZeroDivisionError):
        turns.take()
    engine.close()
    assert {id_: everything(owner, id_) for id_ in (1, 2)} == before


def test_a_trial_leaves_nothing_behind(owner, clock):
    engine, turns = played(owner, clock, 1)
    counts = """SELECT (SELECT count(*) FROM live_matches), (SELECT count(*) FROM match_plays),
        (SELECT count(*) FROM player_match_statistics),
        (SELECT md5(string_agg(m::text, '' ORDER BY id)) FROM matches m)"""
    before = rows(owner, counts)
    found = faults.Faults({1: ValueError()})
    faults.refuse_if_shared(engine, found, Random(0))
    assert rows(owner, counts) == before
    engine.close()


def test_the_search_by_halves_names_those_refused_and_writes_nothing(owner, clock):
    engine, turns = played(owner, clock, *range(1, 31), turns=3)
    refuse(owner, 1, 17, 30)
    clock.after(20)
    now = clock.now
    moved = [moves.move_of(m, m.advance(now), [], was="live") for m in turns._playing]
    before = {id_: row(owner, id_) for id_ in range(1, 31)}
    assert sorted(moves.refused(engine, moved, 5)) == [1, 17, 30]
    assert {id_: row(owner, id_) for id_ in range(1, 31)} == before
    engine.close()


def test_what_is_asked_in_the_middle_of_a_turn_is_heard_at_the_next(owner):
    with lock.connect() as engine:
        storage.hear_replays(engine)
        for asked in (7, 8):
            ask(owner, asked)
            with lock.transaction(engine):
                storage.now(engine)
        assert storage.replays_asked(engine) == {7, 8}
        assert storage.replays_asked(engine) == set()


# The command


def replay(start, match_id, planted=""):
    return start(f"replay {match_id}", planted).wait()


def test_the_command_asks_the_engine_that_plays(owner, start, sentry):
    make_due(owner, 1, 2)
    refuse(owner, 2)
    engine = start("match", NO_FORFEIT + FAST)
    wait_until(lambda: states(owner, 1, 2) == {1: "live", 2: "no_result"}, engine)
    wait_until(lambda: len(sentry.received) == 1, engine)
    accept(owner)
    code, logs = replay(start, 2)
    assert code == 0, logs
    assert "Match 2 is played again." in logs
    wait_until(lambda: states(owner, 1, 2) == {1: "live", 2: "live"}, engine)
    code, logs = replay(start, 2)
    assert code == 1
    assert "it is live, not set aside. Nothing changed." in logs
    # Only the engine that holds the lock has written.
    assert {pid for (pid,) in rows(owner, "SELECT DISTINCT pid FROM changes")} - {holder(owner)} == set()
    assert engine.stop()[0] == 0
    assert len(sentry.received) == 1


def test_the_command_says_that_the_match_failed_again(owner, start, sentry):
    make_due(owner, 1, 2)
    refuse(owner, 2)
    engine = start("match", NO_FORFEIT + FAST)
    wait_until(lambda: states(owner, 1, 2) == {1: "live", 2: "no_result"}, engine)
    code, logs = replay(start, 2)
    assert code == 1
    assert "Match 2 met a fault again" in logs
    assert states(owner, 1, 2) == {1: "live", 2: "no_result"}
    assert engine.stop()[0] == 0
    assert len(sentry.received) == 2


def test_the_command_asks_again_an_engine_that_was_not_there(owner, start):
    make_due(owner, 1)
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 1")
    asking = start("replay 1", "from engine.match import replay\nreplay.SECONDS_FOR_AN_ANSWER = 3")
    time.sleep(1.5)
    engine = start("match", NO_FORFEIT + FAST)
    code, logs = asking.wait()
    assert code == 0, logs
    assert states(owner, 1) == {1: "live"}
    assert engine.stop()[0] == 0


def test_with_no_engine_the_command_says_so_and_nothing_starts_later(owner, start):
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 1")
    code, logs = replay(start, 1, "from engine.match import replay\nreplay.SECONDS_FOR_AN_ANSWER = 0.3")
    assert code == 1
    assert "no engine took it up" in logs
    with lock.connect() as engine:
        Turns(engine, Always(PLAYED)).take()
    assert states(owner, 1) == {1: "no_result"}


def test_no_replay_in_a_season_that_another_follows_nor_of_a_number_nobody_has(owner, start):
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 1")
    owner.execute(
        "INSERT INTO seasons (year, heights_measured_on, rules_version, tie_decisions)"
        " SELECT 2027, heights_measured_on + interval '1 year', rules_version, tie_decisions FROM seasons"
    )
    before = everything(owner, 1)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        for asked in (1, 99_999_999):
            ask(owner, asked)
        owner.execute("SELECT pg_notify('replay', 'x')")
        turns.take()
    code, logs = replay(start, 1)
    assert code == 1
    assert "season 2026 is closed, 2027 follows it. Nothing changed." in logs
    assert "no match has this number" in replay(start, 99_999_999)[1]
    assert everything(owner, 1) == before


def test_the_command_cannot_write(owner):
    with lock.connect_to_read() as by_hand:
        with pytest.raises(lock.LockNotHeld), lock.transaction(by_hand):
            pass
        with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
            storage.replay(by_hand, [1])
