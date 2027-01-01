"""The end of a match: counted again from its plays, then written in one transaction."""

import time
from collections import Counter

import psycopg
import pytest
from tests.db.playing import (
    FAST,
    NO_FORFEIT,
    PLAYED,
    Always,
    begun,
    check_every_live_match,
    holder,
    row,
    rows,
    states,
    wait_until,
)
from tests.sample import figures

from engine.match import lock, notes, storage
from engine.match.turns import Turns

LIVE, OVER = ("live_matches", "live_plays"), ("match_plays", "player_match_statistics")
CHANGES = "SELECT match_id, was, became FROM changes WHERE became <> 'live' ORDER BY 1"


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


def play_to_the_end(owner, clock, turns, *ids):
    while "live" in states(owner, *ids).values():
        clock.after(20)
        turns.take()


def play_until_it_fails(owner, clock, turns, fault):
    """What the database held of match 1 before the turn that failed, and why it did."""
    while True:
        before = everything(owner, 1)
        clock.after(20)
        try:
            turns.take()
        except fault as error:
            return before, str(error)


def test_a_whole_match_is_kept_as_it_was_played(owner, clock, monkeypatch):
    begun(owner, clock, 1)
    written = []
    write_plays = storage.write_plays

    def noted(connection, plays):
        check_every_live_match(owner)
        written.extend(play for *_, play in plays)
        write_plays(connection, plays)

    monkeypatch.setattr(storage, "write_plays", noted)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        clock.after(1)
        turns.take()
        play_to_the_end(owner, clock, turns, 1)
        ended = everything(owner, 1)
        clock.after(60)
        turns.take()
    assert everything(owner, 1) == ended

    assert [len(ended[table]) for table in (*LIVE, "match_plays")] == [0, 0, 1]
    [[kept]] = ended["match_plays"]
    lists = ("kinds", "sides", "player_ids", "other_player_ids", "xs_cm", "ys_cm", "periods",
             "clocks_seconds", "home_scores", "away_scores")
    side = {None: 0, "home": 1, "away": 2}
    assert list(zip(*(kept[name] for name in lists), strict=True)) == [
        (
            play.kind, side[play.side],
            play.player.id if play.player else 0, play.other.id if play.other else 0,
            *(play.place or (-1, -1)),
            play.period, play.clock_seconds, play.home_score, play.away_score,
        )
        for play in written
    ]

    [fixture] = ended["matches"]
    last = written[-1]
    assert fixture["status"] == "finished"
    assert (fixture["home_score"], fixture["away_score"]) == (last.home_score, last.away_score)
    ends = [play for play in written if play.kind == "quarter_end"]
    for name, total in (("home_periods", "home_score"), ("away_periods", "away_score")):
        so_far = [getattr(play, total) for play in ends]
        assert fixture[name] == [then - before for before, then in zip([0, *so_far], so_far, strict=False)]

    counted = {player.id: of for player, of in figures(written).items()}
    lines = {line["player_id"]: line for [line] in ended["player_match_statistics"]}
    assert {id_ for id_, of in counted.items() if sum(of.values())} <= lines.keys()
    for id_, line in lines.items():
        for name in ("points", "rebounds_offensive", "rebounds_defensive", "assists", "steals",
                     "blocks", "turnovers", "fouls", "free_throws_made"):
            assert line[name] == counted.get(id_, Counter())[name], name
    assert sum(line["plus_minus"] for line in lines.values()) == 0


@pytest.mark.parametrize(
    "statement",
    [
        "INSERT ON match_plays",
        "INSERT ON player_match_statistics",
        "DELETE ON live_matches",
        "DELETE ON live_plays",
        "UPDATE OF home_score ON matches",
    ],
)
def test_a_fault_anywhere_in_the_final_write_leaves_the_match_live(owner, clock, statement):
    begun(owner, clock, 1)
    owner.execute(f"""
        CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'planted'; END $$;
        CREATE TRIGGER planted AFTER {statement} FOR EACH ROW EXECUTE FUNCTION fail()""")
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        before, why = play_until_it_fails(owner, clock, turns, psycopg.errors.RaiseException)
    assert why.startswith("planted")
    assert everything(owner, 1) == before
    check_every_live_match(owner)

    owner.execute("DROP FUNCTION fail CASCADE")
    with lock.connect() as engine:
        play_to_the_end(owner, clock, Turns(engine, Always(PLAYED)), 1)
    after = everything(owner, 1)
    assert [bool(after[table]) for table in (*LIVE, *OVER)] == [False, False, True, True]
    assert rows(owner, CHANGES) == [(1, "live", "finished")]


@pytest.mark.parametrize(
    ("damage", "what"),
    [
        ("UPDATE live_plays SET home_score = home_score + 1 WHERE number = 30", "a score out of order"),
        ("DELETE FROM live_plays WHERE number = 30", "another number of plays"),
        (
            "UPDATE live_plays SET player_id = (SELECT min(player_id) FROM registrations"
            " WHERE team_id NOT IN (SELECT unnest(ARRAY[home_team_id, away_team_id]) FROM matches"
            " WHERE id = 1)) WHERE number = 1",
            "players",
        ),
        (
            "UPDATE live_plays SET side = CASE side WHEN 'home' THEN 'away' ELSE 'home' END WHERE number = 1",
            "not on court",
        ),
    ],
)
def test_a_match_its_plays_do_not_make_is_not_written_and_keeps_its_saved_point(
    owner, clock, damage, what
):
    begun(owner, clock, 1)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        for _ in range(60):
            clock.after(20)
            turns.take()
        owner.execute(damage)
        before, why = play_until_it_fails(owner, clock, turns, notes.Damaged)
    assert why.startswith("Match 1 cannot end: ")
    assert what in why
    assert everything(owner, 1) == before
    assert before["matches"][0]["status"] == "live"


def test_only_a_match_in_the_state_it_was_read_in_is_finished(owner, clock):
    begun(owner, clock, 1)
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        clock.after(1)
        turns.take()
        before = everything(owner, 1)
        result = storage.Result(
            1, [1, 0, 0, 0], [0, 0, 0, 0],
            [storage.StoredPlay("tip_off", "home", None, None, None, None, 1, 600, 0, 0)], {},
        )

        def finish():
            with lock.transaction(engine):
                storage.finish(engine, [result], was="scheduled")

        def close_live():
            with lock.transaction(engine):
                storage.close_live(engine, [1, 2])

        with pytest.raises(RuntimeError, match="1 matches to finish, 0 of them still scheduled"):
            finish()
        with pytest.raises(RuntimeError, match="2 live matches to close, 1 of them"):
            close_live()
    assert everything(owner, 1) == before


# Says it has written the end of a match, and tries to commit it two seconds later.
HALFWAY_TO_THE_RESULT = (
    "import time\n"
    "from engine.match import storage\n"
    "finish = storage.finish\n"
    "def halfway(connection, results, **was):\n"
    "    finish(connection, results, **was)\n"
    "    if results:\n"
    "        print('halfway', *[result.match_id for result in results], flush=True)\n"
    "        time.sleep(2)\n"
    "        print('goes on', flush=True)\n"
    "storage.finish = halfway\n"
)


def test_an_engine_cut_while_it_writes_a_result_leaves_it_to_the_next(owner, clock, start):
    ids = tuple(range(1, 41))
    begun(owner, clock, *ids)
    # Until one of them has a second or two left, and cannot be level at the end.
    about_to_end = """
        SELECT match_id FROM live_matches
        WHERE period = 4 AND clock_seconds BETWEEN 1 AND 3 AND abs(home_score - away_score) > 3"""
    with lock.connect() as engine:
        turns = Turns(engine, Always(PLAYED))
        while not rows(owner, about_to_end):
            clock.after(5)
            turns.take()
    already = {id_ for id_, state in states(owner, *ids).items() if state == "finished"}

    first = start("match", NO_FORFEIT + FAST + HALFWAY_TO_THE_RESULT)
    halfway, *ending = first.process.stdout.readline().split()
    assert halfway == "halfway"
    ending = [int(id_) for id_ in ending]
    first_pid = holder(owner)
    second = start("match", NO_FORFEIT + FAST)
    second.wait_until_up()
    before = [everything(owner, id_) for id_ in ending]
    assert all(of["matches"][0]["status"] == "live" and of["live_plays"] for of in before)
    assert not any(of[table] for of in before for table in OVER)

    owner.execute("SELECT pg_terminate_backend(%s, 5000)", (first_pid,))
    assert first.process.stdout.readline() == "goes on\n"
    wait_until(lambda: set(states(owner, *ending).values()) == {"finished"}, second)

    after = [everything(owner, id_) for id_ in ending]
    assert all(of["match_plays"] and not of["live_matches"] and not of["live_plays"] for of in after)
    by = dict(rows(owner, "SELECT match_id, pid FROM changes WHERE became = 'finished'"))
    assert len(by) == rows(owner, "SELECT count(*) FROM changes WHERE became = 'finished'")[0][0]
    assert {by[id_] for id_ in ending} == {holder(owner)} != {first_pid}
    assert first_pid not in {pid for id_, pid in by.items() if id_ not in already}
    # The first engine, back and waiting, has had ten turns.
    time.sleep(1)
    assert first_pid != holder(owner)
    # Those that go on lost nothing, and no match is half done.
    check_every_live_match(owner)
    assert rows(owner, "SELECT count(*) FROM match_plays") == [(len(by),)]
    code, logs = first.stop()
    assert code == 0
    assert "another engine is playing" in logs
    assert second.stop()[0] == 0


def test_a_match_taken_up_by_another_engine_is_counted_over_both(owner, clock):
    begun(owner, clock, 1)
    for _ in range(3):
        with lock.connect() as engine:
            turns = Turns(engine, Always(PLAYED))
            for _ in range(40):
                clock.after(20)
                turns.take()
        clock.after(600)
    with lock.connect() as engine:
        play_to_the_end(owner, clock, Turns(engine, Always(PLAYED)), 1)
    assert states(owner, 1) == {1: "finished"}
    assert row(owner, 1) is None


def test_a_match_already_over_when_an_engine_takes_it_up_gets_its_result(owner, clock, monkeypatch):
    begun(owner, clock, 1)
    with monkeypatch.context() as held, lock.connect() as engine:
        held.setattr(Turns, "_finish", lambda *_: None)
        turns = Turns(engine, Always(PLAYED))
        while not rows(owner, "SELECT FROM live_matches WHERE engine_notes -> 'game' ->> 'over' = 'true'"):
            clock.after(20)
            turns.take()
    with lock.connect() as engine:
        Turns(engine, Always(PLAYED)).take()
    assert states(owner, 1) == {1: "finished"}
    assert row(owner, 1) is None
