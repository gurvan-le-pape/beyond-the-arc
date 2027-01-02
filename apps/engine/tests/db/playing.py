"""What the tests of `match` on a database share: matches made due, and how they stand."""

import time
from itertools import groupby
from random import Random

from engine.match import lock, storage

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


def begun(owner, clock, *ids):
    """These matches began two hours and a half ago, and the engine's clock with them."""
    make_due(owner, *ids, ago="150 minutes")
    [(clock.now,)] = rows(owner, "SELECT min(starts_at) FROM matches WHERE starts_at < now()")


def row(owner, match_id):
    return owner.execute(
        f"SELECT {', '.join(storage.Saved._fields)} FROM live_matches WHERE match_id = %s", (match_id,)
    ).fetchone()


LIVE, OVER = ("live_matches", "live_plays"), ("match_plays", "player_match_statistics")


def everything(owner, match_id):
    """All that the database holds of a match."""
    of_match = {
        table: owner.execute(
            f"SELECT to_jsonb(t) FROM {table} t WHERE match_id = %s ORDER BY 1", (match_id,)
        ).fetchall()
        for table in (*LIVE, *OVER)
    }
    fixture = owner.execute("SELECT to_jsonb(m) FROM matches m WHERE id = %s", (match_id,)).fetchone()
    return of_match | {"matches": fixture}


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


# Planted in an engine that is a process of its own.
FAST = "from engine.match import command\ncommand.TICK_SECONDS = 0.1\n"
# No forfeit, whatever is drawn.
NO_FORFEIT = (
    "from engine.shared import settings\n"
    "settings.FORFEIT_ODDS.update(dict.fromkeys(settings.FORFEIT_ODDS, 0))\n"
)
