"""What `/metrics` says of the matches, read from an engine that is a process of its own."""

import time
from datetime import timedelta

from tests.db.playing import (
    FAST,
    NO_FORFEIT,
    PLAYED,
    Always,
    begun,
    holder,
    make_due,
    rows,
    states,
    wait_until,
)

from engine.match import lock, storage
from engine.match.turns import Turns

NOT_PLAYING = {"engine_playing": 0}


def figures(engine):
    """Those of the matches, by name."""
    lines = [line.split() for line in engine.get("/metrics")[1].splitlines()]
    return {
        name: float(value)
        for name, value in (line for line in lines if len(line) == 2)
        if name.startswith("engine_") and not name.startswith("engine_turn_seconds")
    }


def turns_longer_than(engine, seconds):
    lines = dict(line.rsplit(" ", 1) for line in engine.get("/metrics")[1].splitlines())
    return float(lines["engine_turn_seconds_count"]) - float(
        lines[f'engine_turn_seconds_bucket{{le="{seconds}"}}']
    )


def test_it_says_how_the_matches_stand(owner, start):
    make_due(owner, 1, 2, 3)
    make_due(owner, 4, 5, ago="4 hours")
    make_due(owner, 6, ago="2 days")
    owner.execute("UPDATE matches SET status = 'no_result' WHERE id = 7")
    # As `match` runs on a cluster, but for the past, for which it is given no time.
    engine = start("match", NO_FORFEIT + "from engine.match import command\ncommand.SECONDS_FOR_A_BATCH = 9\n")
    engine.wait_until_up()
    wait_until(lambda: figures(engine).get("engine_live_matches") == 3, engine)

    seen = []
    until = time.monotonic() + 12
    while time.monotonic() < until:
        seen.append(figures(engine))
        time.sleep(0.2)

    delays = [read.pop("engine_behind_seconds") for read in seen]
    ages = [read.pop("engine_oldest_late_match_seconds") for read in seen]
    assert all(
        read == {
            "engine_playing": 1,
            "engine_live_matches": 3,
            "engine_late_matches": 3,
            "engine_matches_without_result": 1,
        }
        for read in seen
    )
    assert all(0 <= delay < 7 for delay in delays)
    # Read all along two turns, and not only just after one.
    assert max(delays) > 4
    assert all(172_800 <= age < 172_800 + 30 for age in ages)


def test_what_it_counts_late_is_due_and_has_not_started(owner):
    make_due(owner, 1)
    [(starts_at,)] = rows(owner, "SELECT starts_at FROM matches WHERE id = 1")
    with lock.connect() as engine:
        for after, late in ((timedelta(seconds=1, microseconds=-1), 0), (timedelta(seconds=1), 1)):
            assert storage.standing(engine, starts_at + after) == (0, late, late, 0)


def test_one_due_since_the_turn_is_not_late(owner, clock):
    begun(owner, clock, 1)
    clock.after(-10)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        turns.take()
        clock.after(12)
        assert turns.standing() == (0, 0, 0, 0)
        turns.take()
        assert turns.standing() == (1, 0, 0, 0)
        # Four hours go by without a turn: another is of the past.
        make_due(owner, 2, ago="149 minutes")
        clock.after(4 * 3600)
        turns.take()
        assert turns.standing()[:2] == (0, 1)


# Its third turn takes ten seconds.
SLOW = (
    "import time\n"
    "from engine.match.turns import Turns\n"
    "take, taken = Turns.take, []\n"
    "def slow(turns):\n"
    "    taken.append(1)\n"
    "    if len(taken) == 3:\n"
    "        print('hangs', flush=True)\n"
    "        time.sleep(10)\n"
    "    take(turns)\n"
    "Turns.take = slow\n"
)


def test_its_delay_grows_while_a_turn_hangs_and_that_turn_is_kept(owner, start):
    make_due(owner, 1)
    engine = start("match", NO_FORFEIT + FAST + SLOW)
    assert engine.process.stdout.readline() == "hangs\n"
    first = figures(engine)["engine_behind_seconds"]
    time.sleep(3)
    assert 2.9 < figures(engine)["engine_behind_seconds"] - first < 4
    assert turns_longer_than(engine, "5.0") == 0

    wait_until(lambda: figures(engine)["engine_behind_seconds"] < 1, engine)
    assert turns_longer_than(engine, "5.0") == 1


def test_its_delay_grows_from_the_lock_if_the_first_turn_hangs(owner, start):
    engine = start("match", FAST + SLOW.replace("== 3", "== 1"))
    assert engine.process.stdout.readline() == "hangs\n"
    time.sleep(2)
    read = figures(engine)
    assert read.pop("engine_behind_seconds") >= 2
    assert read == {"engine_playing": 1}


def test_its_delay_counts_the_turn_itself(owner, start):
    """What a turn writes is as old as its start."""
    make_due(owner, 1)
    engine = start("match", NO_FORFEIT + FAST + SLOW.replace("== 3", "> 0").replace("sleep(10)", "sleep(1)"))
    engine.wait_until_up()
    wait_until(lambda: "engine_live_matches" in figures(engine), engine)
    seen = [figures(engine)["engine_behind_seconds"] for _ in range(200)]
    assert all(1 <= delay < 3 for delay in seen)


def test_only_the_engine_that_plays_says_how_the_matches_stand(owner, start):
    make_due(owner, 1)
    first = start("match", NO_FORFEIT + FAST)
    wait_until(lambda: states(owner, 1) == {1: "live"}, first)
    wait_until(lambda: figures(first).get("engine_live_matches") == 1, first)
    second = start("match", NO_FORFEIT + FAST)
    second.wait_until_up()
    time.sleep(0.5)
    assert figures(second) == NOT_PLAYING

    # It loses the lock, which the second takes.
    owner.execute("SELECT pg_terminate_backend(%s, 5000)", (holder(owner),))
    wait_until(lambda: figures(second).get("engine_live_matches") == 1, second)
    assert figures(first) == NOT_PLAYING
