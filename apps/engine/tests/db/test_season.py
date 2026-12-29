"""The `season` command, on the real clubs of two small departments, as the engine's role."""

from contextlib import contextmanager
from datetime import date

import psycopg
import pytest

from engine.season import checks, cloudflare, command, storage
from engine.season.first_season import first_season
from engine.season.players import first_registrations
from engine.season.teams import make_teams
from engine.shared import database

TABLES = ("seasons", "championships", "pools", "teams", "players", "registrations", "matches")
ALPS = ["04", "05"]


@pytest.fixture(autouse=True)
def emptied(monkeypatch):
    """How many times Cloudflare was emptied, as a list."""
    times = []
    monkeypatch.setattr(cloudflare, "empty", lambda: times.append(1))
    return times


def run(year=2026, committees=ALPS, national=False, dry_run=False):
    command.run(year, committees=committees, national=national, dry_run=dry_run)


def counts(owner):
    return {
        table: owner.execute(f"SELECT count(*) FROM {table}").fetchone()[0] for table in TABLES
    }


def everything(owner):
    return {table: owner.execute(f"SELECT * FROM {table} ORDER BY 1, 2").fetchall() for table in TABLES}


NOTHING = dict.fromkeys(TABLES, 0)


def test_every_row_says_what_was_worked_out(clubs):
    run()
    with database.connect() as connection:
        season = first_season(storage.clubs(connection, ALPS), 2026, national=False)

    [row] = clubs.execute("SELECT * FROM seasons").fetchall()
    assert row == (2026, 1, [], date(2026, 9, 1))

    places = clubs.execute("""
        SELECT league_id, committee_id, c.category, c.gender, division, up_sure, up_shared,
          up_rivals, down_sure, down_shared, letter, array_agg((club_id, number) ORDER BY club_id, number)
        FROM championships c JOIN pools ON championship_id = c.id JOIN teams ON pool_id = pools.id
        GROUP BY c.id, pools.id""").fetchall()
    letters = {}
    expected = []
    for championship, pool, _ in season.calendar:
        letter = letters[id(championship)] = letters.get(id(championship), 64) + 1
        up, down = championship.up, championship.down
        expected.append((
            championship.league_id, championship.committee_id, championship.category,
            championship.gender, championship.division, up.sure, up.shared, up.rivals,
            down.sure, down.shared, chr(letter), [(str(c), str(n)) for c, n in sorted(pool)],
        ))
    assert sorted(places, key=str) == sorted(expected, key=str)

    matches = clubs.execute("""
        SELECT m.round, m.starts_at, home.category, home.gender, home.club_id, home.number,
          away.club_id, away.number, status
        FROM matches m JOIN teams home ON home.id = home_team_id JOIN teams away ON away.id = away_team_id
        """).fetchall()
    assert sorted(matches) == sorted(
        (f.round, f.starts_at, c.category, c.gender, *f.home, *f.away, "scheduled")
        for c, _, fixtures in season.calendar
        for f in fixtures
    )

    registered = clubs.execute("""
        SELECT p.id, p.name, p.gender, p.birth_date, p.position, r.club_id, r.category, height_cm,
          number, shirt
        FROM registrations r JOIN players p ON p.id = player_id LEFT JOIN teams ON teams.id = team_id
        ORDER BY p.id""").fetchall()
    of_teams = [(r, team.number, shirt) for team in season.teams for shirt, r in team.players.items()]
    without = [(r, None, None) for r in season.without_team]
    assert without
    assert registered == sorted(
        (
            r.player.id, r.player.name, r.player.gender, r.player.birth_date, r.player.position,
            r.club_id, r.category, r.height_cm, number, shirt,
        )
        for r, number, shirt in of_teams + without
    )


def test_the_players_of_a_team_no_championship_can_take_are_registered_without_one(clubs):
    # Nine clubs: some categories have fewer than eight teams.
    alone = ["05"]
    run(committees=alone)

    with database.connect() as connection:
        committee_of = storage.clubs(connection, alone).committee_of
    registrations = first_registrations(committee_of, 2026)
    teams, without_team = make_teams(registrations, committee_of, 2026)
    assert counts(clubs)["teams"] < len(teams)
    assert counts(clubs)["registrations"] == counts(clubs)["players"] == len(registrations)
    [in_none] = clubs.execute("SELECT count(*) FROM registrations WHERE team_id IS NULL").fetchone()
    assert in_none > len(without_team)


def test_only_the_departments_named_have_a_season(clubs):
    run()

    codes = clubs.execute("""
        SELECT DISTINCT committees.code FROM registrations JOIN clubs ON clubs.id = club_id
        JOIN committees ON committees.id = committee_id ORDER BY 1""")
    assert [code for (code,) in codes] == ALPS


def test_a_trial_leaves_no_row_and_asks_nothing_of_cloudflare(clubs, emptied, caplog):
    caplog.set_level("INFO")
    run(dry_run=True)

    assert "Matches: " in caplog.text
    assert "nothing is written" in caplog.text
    assert counts(clubs) == NOTHING
    assert emptied == []


def broken_off(rows):
    for number, row in enumerate(rows):
        if number == 100:
            raise RuntimeError("planted")
        yield row


def test_a_failure_midway_leaves_no_row(clubs, monkeypatch, emptied):
    matches = storage._matches
    monkeypatch.setattr(storage, "_matches", lambda *season: broken_off(matches(*season)))
    with pytest.raises(RuntimeError, match="planted"):
        run()

    assert counts(clubs) == NOTHING
    assert emptied == []


def test_a_season_that_breaks_a_rule_is_not_kept(clubs, monkeypatch):
    matches = storage._matches
    monkeypatch.setattr(storage, "_matches", lambda *season: list(matches(*season))[1:])
    with pytest.raises(checks.Broken, match="every other at home and away: 1 break it"):
        run()

    assert counts(clubs) == NOTHING


def test_a_connection_cut_before_the_end_leaves_no_row_and_the_next_run_writes(clubs, monkeypatch):
    def cut(connection, _):
        clubs.execute("SELECT pg_terminate_backend(%s)", (connection.info.backend_pid,))

    with monkeypatch.context() as during:
        during.setattr(checks, "check", cut)
        with pytest.raises(psycopg.OperationalError):
            run()
    assert counts(clubs) == NOTHING

    run()
    assert counts(clubs)["seasons"] == 1


def test_the_checks_stay_quick_when_a_vacuum_passes_during_the_write(clubs, monkeypatch):
    check = checks.check

    def after_a_vacuum(connection, year):
        # As autovacuum does. It counts no row, since none is committed.
        clubs.execute("VACUUM teams, registrations, matches, pools")
        connection.execute("SET LOCAL statement_timeout = '3s'")
        check(connection, year)

    monkeypatch.setattr(checks, "check", after_a_vacuum)
    # Enough rows for minutes, if each were compared with every other.
    run(committees=["22", "29", "35", "56"])
    assert counts(clubs)["seasons"] == 1


def test_a_second_run_beside_the_first_is_refused(clubs, monkeypatch):
    # Should it wait for the first instead, which waits for it here.
    monkeypatch.setenv("PGOPTIONS", "-c lock_timeout=2s")
    check = checks.check

    def meanwhile(connection, year):
        for other in (2026, 2027):
            with pytest.raises(SystemExit, match="Another run"):
                run(other)
        check(connection, year)

    monkeypatch.setattr(checks, "check", meanwhile)
    run()
    assert counts(clubs)["seasons"] == 1


def test_a_lost_answer_then_a_second_run_make_one_season(clubs, monkeypatch, emptied, caplog):
    commit = database.transaction

    @contextmanager
    def answer_lost(connection, **options):
        with commit(connection, **options):
            yield
        raise psycopg.OperationalError("the answer never came")

    with monkeypatch.context() as during:
        during.setattr(database, "transaction", answer_lost)
        with pytest.raises(psycopg.OperationalError):
            run()
    written = everything(clubs)
    assert len(written["seasons"]) == 1
    assert emptied == []

    caplog.set_level("INFO")
    # Whatever else it is asked.
    run(committees=["2A", "2B"])
    assert "exists already: nothing written" in caplog.text
    assert everything(clubs) == written
    assert emptied == [1]


def test_cloudflare_not_emptied_leaves_the_season_written_and_can_be_run_alone(
    clubs, monkeypatch, emptied, caplog
):
    def refused():
        raise cloudflare.NotEmptied("it refused")

    with monkeypatch.context() as during:
        during.setattr(cloudflare, "empty", refused)
        with pytest.raises(SystemExit) as stopped:
            run()
    assert stopped.value.code == 1
    assert "Season 2026 is written, but Cloudflare" in caplog.text
    assert "it refused" in caplog.text
    written = everything(clubs)
    assert len(written["seasons"]) == 1

    run()
    assert emptied == [1]
    assert everything(clubs) == written


def test_what_it_cannot_make_is_refused(clubs, emptied):
    with pytest.raises(SystemExit, match="No committee has the code 4, 99"):
        run(committees=["04", "4", "99"])
    # Eighteen clubs, for thirty national places.
    with pytest.raises(ValueError, match="for 30 national places"):
        run(national=True)
    assert counts(clubs) == NOTHING

    run()
    with pytest.raises(SystemExit, match="2027 cannot be made from season 2026"):
        run(2027)
    assert counts(clubs)["seasons"] == 1
    assert emptied == [1]


def test_no_club_makes_no_season(clubs):
    clubs.execute("TRUNCATE clubs CASCADE")
    with pytest.raises(SystemExit, match="No club"):
        run(committees=None)
    assert counts(clubs) == NOTHING


# Each breaks one rule, in a season that holds.
FAULTS = {
    "a team has 8 to 12 players": """
        UPDATE registrations SET team_id = NULL, shirt = NULL
        WHERE team_id = 1 AND shirt > (
          SELECT shirt FROM registrations WHERE team_id = 1 ORDER BY shirt OFFSET 6 LIMIT 1)""",
    "every team of a pool meets every other at home and away": "DELETE FROM matches WHERE id = 1",
    "a team plays once in a round": "UPDATE matches SET round = 2 WHERE id = 1",
    "a team plays once in a weekend": """
        UPDATE matches SET starts_at = (SELECT min(starts_at) + interval '1 hour' FROM matches later
          WHERE later.pool_id = matches.pool_id AND later.round = 2) WHERE id = 1""",
    "fewer places down are shared than there are pools": """
        UPDATE championships SET down_shared = 1 WHERE id = (
          SELECT championship_id FROM pools GROUP BY 1 HAVING count(*) = 1 ORDER BY 1 LIMIT 1)""",
}


@pytest.mark.parametrize("rule", FAULTS)
def test_each_broken_rule_is_named(clubs, rule):
    run()
    with database.connect() as connection:
        checks.check(connection, 2026)
        assert clubs.execute(FAULTS[rule]).rowcount > 0
        with pytest.raises(checks.Broken, match=f"^{rule}: [0-9]+ break it, number [0-9]+ first$"):
            checks.check(connection, 2026)


# With its teams, whose number must be too small, too large, or not ten.
@pytest.mark.parametrize(
    ("level", "pools", "teams", "broken"),
    [
        ("regional", 1, 7, True), ("regional", 1, 8, False), ("regional", 1, 15, False),
        ("regional", 1, 16, True), ("regional", 2, 12, False), ("regional", 2, 13, True),
        ("national", 1, 10, False), ("national", 1, 9, True), ("national", 1, 11, True),
    ],
)
def test_the_size_of_a_pool(clubs, level, pools, teams, broken):
    clubs.execute("INSERT INTO seasons VALUES (2026, 1, '[]', '2026-09-01')")
    clubs.execute(
        "INSERT INTO championships (id, season, league_id, category, gender, division, up_sure,"
        " up_shared, up_rivals, down_sure, down_shared)"
        " SELECT 1, 2026, CASE WHEN %s = 'regional' THEN min(id) END, 'Seniors', 'male', 1, 0, 0, 0, 0, 0"
        " FROM leagues",
        (level,),
    )
    for pool in range(1, pools + 1):
        clubs.execute(
            "INSERT INTO pools VALUES (%s, 1, %s, 2026, 'Seniors', 'male')", (pool, "AB"[pool - 1])
        )
        clubs.execute(
            "INSERT INTO teams SELECT %(pool)s * 100 + row_number() OVER (), id, %(pool)s, %(pool)s,"
            " 2026, 'Seniors', 'male' FROM clubs ORDER BY id LIMIT %(teams)s",
            {"pool": pool, "teams": teams},
        )
    with database.connect() as connection, pytest.raises(checks.Broken) as failure:
        checks.check(connection, 2026)
    assert ("a pool has 8 to 12 teams" in str(failure.value)) == broken
