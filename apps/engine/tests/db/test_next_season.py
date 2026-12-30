"""A season made from the one before, on the real clubs, as the engine's role: what it leaves
alone, what it refuses, and what it records."""

from contextlib import contextmanager
from datetime import date

import psycopg
import pytest

from engine.season import checks, cloudflare, command, last_season, next_season, storage
from engine.shared import database
from engine.shared.ranking import Result, final_table, separate

TABLES = ("championships", "pools", "teams", "players", "registrations", "matches")
ALPS = ["04", "05"]
BRITTANY = ["22", "29", "35", "56"]


@pytest.fixture(autouse=True)
def emptied(monkeypatch):
    """How many times Cloudflare was emptied, as a list."""
    times = []
    monkeypatch.setattr(cloudflare, "empty", lambda: times.append(1))
    return times


def run(year, committees=None, national=True, dry_run=False):
    command.run(year, committees=committees, national=national, dry_run=dry_run)


def play(owner, year):
    """A result for every match of the season. In one pool out of four every team wins at home
    by one point, so that all of them end level."""
    owner.execute(
        """
        UPDATE matches SET status = 'finished', home_score = home + 45, away_score = away + 45,
          home_periods = ARRAY[home, 15, 15, 15], away_periods = ARRAY[away, 15, 15, 15]
        FROM (
          SELECT matches.id,
            CASE WHEN pool_id % 4 = 0 THEN 16 ELSE 10 + hash % 8 END AS home,
            CASE WHEN pool_id % 4 = 0 THEN 15 ELSE 10 + (hash % 8 + 1 + (hash >> 8) % 7) % 8 END AS away
          FROM matches CROSS JOIN LATERAL (SELECT abs(hashint4(matches.id)) AS hash) AS drawn
        ) AS results, pools
        WHERE matches.id = results.id AND pools.id = pool_id AND season = """ + f"{year}"
    )
    owner.execute(
        """
        UPDATE matches SET status = 'forfeit', home_score = 20, away_score = 0,
          home_periods = '{}', away_periods = '{}'
        FROM pools
        WHERE pools.id = pool_id AND pool_id % 4 > 0 AND matches.id % 60 = 0 AND season = """ + f"{year}"
    )


def everything_of(owner, year):
    """Every row of the season, whole."""
    asked = {"players": "SELECT * FROM players WHERE id IN (SELECT player_id FROM registrations WHERE season = %s)"}
    asked["matches"] = """SELECT matches.* FROM matches JOIN pools ON pools.id = pool_id WHERE season = %s"""
    rows = {"seasons": owner.execute("SELECT * FROM seasons WHERE year = %s", (year,)).fetchall()}
    for table in TABLES:
        query = asked.get(table, f"SELECT * FROM {table} WHERE season = %s")
        rows[table] = sorted(owner.execute(query, (year,)).fetchall(), key=str)
        assert rows[table]
    return rows


def years(owner):
    return [year for (year,) in owner.execute("SELECT year FROM seasons ORDER BY 1")]


@pytest.fixture
def closed(clubs):
    """The season 2026 of two small departments, played to its end."""
    run(2026, ALPS, national=False)
    play(clubs, 2026)
    return clubs


def test_a_new_season_changes_nothing_of_the_one_before(closed, emptied):
    before = everything_of(closed, 2026)
    run(2027)

    assert years(closed) == [2026, 2027]
    assert everything_of(closed, 2026) == before
    after = everything_of(closed, 2027)
    assert len(after["registrations"]) == len(before["registrations"])
    assert after["seasons"][0][3] == date(2027, 9, 1)
    assert emptied == [1, 1]

    run(2027)
    assert everything_of(closed, 2026) == before
    assert everything_of(closed, 2027) == after


def test_every_row_says_what_was_worked_out(closed):
    with database.connect() as connection:
        season = next_season.next_season(last_season.read(connection, 2026))
    run(2027)

    [(ties,)] = closed.execute("SELECT tie_decisions FROM seasons WHERE year = 2027").fetchall()
    assert ties == [tie._asdict() for tie in season.ties]
    assert ties
    reasons = closed.execute(
        "SELECT category, gender, (club_id, number), reason FROM teams WHERE season = 2027 AND reason IS NOT NULL"
    ).fetchall()
    assert {(c, g, tuple(map(int, entry))): reason for c, g, entry, reason in reasons} == season.reasons
    assert reasons
    registered = closed.execute("""
        SELECT p.id, p.name, p.birth_date, r.club_id, r.category, height_cm, number, shirt
        FROM registrations r JOIN players p ON p.id = player_id LEFT JOIN teams ON teams.id = team_id
        WHERE r.season = 2027 ORDER BY p.id""").fetchall()
    of_teams = [(r, team.number, shirt) for team in season.teams for shirt, r in team.players.items()]
    assert registered == sorted(
        (r.player.id, r.player.name, r.player.birth_date, r.club_id, r.category, r.height_cm, number, shirt)
        for r, number, shirt in of_teams + [(r, None, None) for r in season.without_team]
    )


def test_a_trial_leaves_no_row(closed, emptied, caplog):
    caplog.set_level("INFO")
    run(2027, dry_run=True)

    assert "nothing is written" in caplog.text
    assert "Players who stopped: " in caplog.text
    assert years(closed) == [2026]
    assert emptied == [1]


# What each leaves in the season before, and how it is named. The first match is number 1.
NOT_CLOSED = {
    "missing": ("DELETE FROM matches WHERE id = 1", r"1 missing: \d+ at home to \d+ in pool 1"),
    "doubled": (
        """ALTER TABLE matches DROP CONSTRAINT matches_one_per_direction;
        INSERT INTO matches SELECT 999999, pool_id, round, starts_at, home_team_id, away_team_id,
          status, home_score, away_score, home_periods, away_periods FROM matches WHERE id = 1""",
        r"1 one too many: \d+ at home to \d+ in pool 1",
    ),
    "live": ("SET status = 'live'", "1 live: 1"),
    "without a result": ("SET status = 'no_result'", "1 without a result: 1"),
    "late": ("SET status = 'scheduled', starts_at = now() - interval '1 hour'", "1 late: 1"),
    "to come": ("SET status = 'scheduled', starts_at = now() + interval '1 hour'", "1 still to come: 1"),
    "a forfeit of 19": (
        """ALTER TABLE matches DROP CONSTRAINT matches_forfeit_20_to_0;
        UPDATE matches SET status = 'forfeit', home_score = 19, away_score = 0,
          home_periods = '{}', away_periods = '{}' WHERE id = 1""",
        "1 with a score that cannot be: 1",
    ),
    "a draw": (
        """ALTER TABLE matches DROP CONSTRAINT matches_finished_without_a_tie;
        UPDATE matches SET status = 'finished', home_score = 60, away_score = 60,
          home_periods = '{15,15,15,15}', away_periods = '{15,15,15,15}' WHERE id = 1""",
        "1 with a score that cannot be: 1",
    ),
}


@pytest.mark.parametrize("fault", NOT_CLOSED)
def test_a_season_that_is_not_closed_makes_no_other(closed, emptied, fault):
    change, named = NOT_CLOSED[fault]
    if change.startswith("SET"):
        change = f"""UPDATE matches {change}, home_score = NULL, away_score = NULL,
          home_periods = '{{}}', away_periods = '{{}}' WHERE id = 1"""
    closed.execute(change)

    with pytest.raises(SystemExit, match=f"Season 2026 is not closed: nothing written. {named}\\.$"):
        run(2027)
    assert years(closed) == [2026]
    assert emptied == [1]


def test_every_kind_of_fault_is_named_at_once_and_a_long_list_is_cut(closed):
    closed.execute("""UPDATE matches SET status = 'live', home_score = NULL, away_score = NULL,
      home_periods = '{}', away_periods = '{}' WHERE id <= 12""")
    closed.execute("DELETE FROM matches WHERE id = 20")

    with pytest.raises(SystemExit) as stopped:
        run(2027)
    assert "12 live: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 2 more; 1 missing: " in str(stopped.value)


def test_only_the_next_year_can_be_made(closed):
    for year in (2025, 2028):
        with pytest.raises(SystemExit, match=f"After season 2026 comes 2027, not {year}"):
            run(year)
    # The clubs and the levels are those of the season before.
    for options in ({"committees": ALPS}, {"national": False}):
        with pytest.raises(SystemExit, match="Run it without --committees and --without-national"):
            run(2027, **options)
    assert years(closed) == [2026]


def test_a_failure_midway_leaves_no_row(closed, monkeypatch):
    before = everything_of(closed, 2026)

    @contextmanager
    def undone(connection, **options):
        with written(connection, **options):
            yield
            raise RuntimeError("planted")

    written = database.transaction
    monkeypatch.setattr(database, "transaction", undone)
    with pytest.raises(RuntimeError, match="planted"):
        run(2027)
    assert years(closed) == [2026]
    assert everything_of(closed, 2026) == before


def rebuilt(owner, year):
    """The ties of a season's record, made again from the stored rows and nothing else."""
    [(version, ties)] = owner.execute(
        "SELECT rules_version, tie_decisions FROM seasons WHERE year = %s", (year,)
    ).fetchall()
    again = []
    for tie in ties:
        teams = [id_ for (id_,) in owner.execute("SELECT id FROM teams WHERE pool_id = %s", (tie["pool"],))]
        results = [
            Result(*row) for row in owner.execute(
                "SELECT home_team_id, away_team_id, home_score, away_score, status FROM matches"
                " WHERE pool_id = %s", (tie["pool"],),
            )
        ]
        table = final_table(teams, results)
        [rank] = {row.rank for row in table if row.team in tie["teams"]}
        again.append(
            separate(table, results, rank, rules_version=version, season=year - 1, pool=tie["pool"])._asdict()
        )
    return ties, again


def test_the_record_of_a_tie_can_be_made_again_years_later(clubs, monkeypatch):
    run(2026, BRITTANY, national=False)
    play(clubs, 2026)
    run(2027)
    record = everything_of(clubs, 2027)["seasons"]
    ties, again = rebuilt(clubs, 2027)
    assert again == ties
    drawn = {team for tie in ties for draw in tie["draws"] for team in draw}
    assert drawn
    # One of the teams at least is no more.
    [(gone,)] = clubs.execute(
        """SELECT count(*) FROM teams old WHERE id = ANY(%s) AND NOT EXISTS (
          SELECT FROM teams WHERE season = 2027 AND (club_id, category, gender, number)
            = (old.club_id, old.category, old.gender, old.number))""",
        ([team for tie in ties for team in tie["teams"]],),
    ).fetchall()
    assert gone

    # The rules move on: the version of each season is its own.
    for module in (next_season, storage):
        monkeypatch.setattr(module, "RULES_VERSION", 2)
    play(clubs, 2027)
    run(2028)
    assert everything_of(clubs, 2027)["seasons"] == record
    assert rebuilt(clubs, 2027) == (ties, ties)
    later, again = rebuilt(clubs, 2028)
    assert later
    assert again == later


def test_the_engine_cannot_change_a_record_once_written(closed):
    run(2027)
    for change in ("UPDATE seasons SET tie_decisions = '[]'", "DELETE FROM seasons WHERE year = 2027"):
        with database.connect() as connection, pytest.raises(psycopg.errors.InsufficientPrivilege):
            connection.execute(change)


TIE = "a tie names a pool of the season before, and teams of it"
SECOND = "a club's second team plays lower than the first, or in the last division with it"
FAULTS = {
    "a pool of the new season": (TIE, """
        UPDATE seasons SET tie_decisions = jsonb_set(tie_decisions, '{0,pool}',
          (SELECT to_jsonb(max(id)) FROM pools)) WHERE year = 2027"""),
    "another pool of the season before": (TIE, """
        UPDATE seasons SET tie_decisions = jsonb_set(tie_decisions, '{0,pool}',
          (SELECT to_jsonb(min(id)) FROM pools WHERE id <> (tie_decisions #>> '{0,pool}')::integer))
        WHERE year = 2027"""),
    # The first team takes the place of the second, and the second that of the first.
    "a second team higher than the first": (SECOND, """
        WITH apart AS (
          SELECT one.id AS first, two.id AS second
          FROM teams one JOIN teams two USING (season, club_id, category, gender)
          JOIN pools a ON a.id = one.pool_id JOIN pools b ON b.id = two.pool_id
          WHERE one.season = 2027 AND one.number = 1 AND two.number = 2
            AND a.championship_id <> b.championship_id LIMIT 1)
        UPDATE teams SET number = CASE teams.id WHEN first THEN 2 ELSE 1 END
        FROM apart WHERE teams.id IN (first, second)"""),
}


# A second team put in the pool of the first, where a division is not the last, then where it is
# the last of a region and their department has a championship.
SHARED = {
    "in a division that is not the last": "EXISTS (SELECT FROM championships lower WHERE"
    " (lower.season, lower.category, lower.gender, lower.division) = (c.season, c.category, c.gender, c.division + 1)"
    " AND lower.committee_id = c.committee_id)",
    "in a region": "c.league_id IS NOT NULL AND EXISTS (SELECT FROM championships d WHERE"
    " (d.season, d.category, d.gender, d.committee_id) = (c.season, c.category, c.gender, clubs.committee_id))",
}


@pytest.mark.parametrize("where", SHARED)
def test_two_teams_of_a_club_in_a_division_they_cannot_share_are_named(clubs, where):
    run(2026, BRITTANY, national=False)
    with database.connect() as connection:
        # A team's matches hold it in its pool.
        clubs.execute("SET session_replication_role = replica")
        moved = clubs.execute(f"""
            UPDATE teams SET pool_id = found.pool_id FROM (
              SELECT two.id, one.pool_id FROM teams one
              JOIN teams two USING (season, club_id, category, gender)
              JOIN pools ON pools.id = one.pool_id JOIN championships c ON c.id = championship_id
              JOIN clubs ON clubs.id = club_id
              WHERE one.number = 1 AND two.number = 2 AND one.pool_id <> two.pool_id AND {SHARED[where]}
              LIMIT 1) AS found
            WHERE teams.id = found.id""")
        assert moved.rowcount == 1
        with pytest.raises(checks.Broken, match=f"{SECOND}: [0-9]+ break it"):
            checks.check(connection, 2026)


@pytest.mark.parametrize("fault", FAULTS)
def test_each_broken_rule_is_named(closed, fault):
    rule, change = FAULTS[fault]
    run(2027)
    # Two teams exchange their numbers one after the other.
    closed.execute("ALTER TABLE teams DROP CONSTRAINT teams_one_per_number")
    with database.connect() as connection:
        checks.check(connection, 2027)
        assert closed.execute(change).rowcount > 0
        with pytest.raises(checks.Broken, match=f"^{rule}: [0-9]+ break it, number [0-9]+ first$"):
            checks.check(connection, 2027)
