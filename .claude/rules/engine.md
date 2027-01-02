---
description: The engine. Rules with their checks, then the library traps.
paths: ["apps/engine/**", "fixtures/**"]
---

# Engine

Two commands. `season`: once a year, by hand, staging first. `match`: all the time; `replay` only asks it for a match again. The rules in full: `docs/engine.md`; the site's `/season-rules` page is the visitors' short version of it.

| Rule | Checked by |
|---|---|
| `season` and `match` share only `shared/` (ages, positions, sizes, ranking, kinds of plays, database access) | import-linter (`apps/engine/.importlinter`) |
| A season is written in one transaction, complete or not at all, for a year named in the command; run again for that year, it changes nothing | `tests/db/test_season.py`: a failure midway, a cut connection, a lost answer, two runs at once; run twice in the boot check |
| What the database cannot refuse in a season is read back from its rows before the commit | `season/checks.py`; `tests/db/test_season.py`, a fault for each rule |
| `season` empties Cloudflare for the site's address only; a failure leaves the season written, and the same command empties it again | `tests/test_cloudflare.py`, `tests/db/test_season.py` |
| A season is made only from a closed one: every expected fixture once, finished or forfeit; it is the year after, with the same clubs and levels | `tests/db/test_next_season.py`: a match missing, doubled, with an impossible score, live, late, to come, `no_result` |
| `match` writes only on the connection that holds its lock, never through a pool | import-linter: only `match/lock.py` imports what opens a connection; `tests/db/test_lock.py`: a write on another connection, or after the lock is lost |
| The lock lost, `match` stops, takes it again, starts from what was committed and never repeats a write from memory | `tests/db/test_match.py`: two engines, the first cut in the middle of a write, at the start of matches and while it writes plays; a commit whose answer is lost; `tests/db/test_set_aside.py`: cut between two turns, and at each read |
| A match starts from one second after its time, in the database's clock, and not once three hours late | `tests/db/test_match.py`: a microsecond on each side of both |
| A write is a transaction that commits at its end, never one inside another nor one that caught an error | `tests/db/test_database.py` |
| Teams level at a deciding place: wins, then difference, in the matches between all of them, worked out once and never again among fewer; points scored; then the draw; never an id. The rank shown stays shared, the decision is recorded once, on the new season's row | `tests/test_ranking.py`, on the examples of `fixtures/ranking`: compared once, each criterion, the draw's text, no number favoured; `tests/test_tables.py`: which ties are kept; `tests/db/test_next_season.py`: made again from the stored rows, for a team that is no more and after a new rules version, and no right to change the record |
| Teams of 8 to 12, and everyone who can have a team has one, at home or in the department; the best in the first team, every position covered where the club can | `tests/test_teams.py`, `tests/figures/test_first_season.py` |
| Before writing a season: a tie names a pool of the season before and teams of it, none in the first season | `season/checks.py`; `tests/db/test_next_season.py`, a pool of another season and another pool |
| Fewer shared places down than pools; no place up from the highest division, none down from the lowest | `tests/figures/test_every_championship.py`; the first also in `season/checks.py` |
| Each summer 24% of the players stop, as many start in the same department, first where the fewest keep a team, and only those without a team at home change club | `tests/test_newcomers.py`, `tests/figures/test_next_season.py` |
| A team that wins a place up goes up, unless a team of its club is in the way, also when two divisions are cut again | `movement.py` stops the command; `tests/test_movement.py` |
| A new season never changes a past season; no replay in one | `tests/db/test_next_season.py`: past rows identical before and after; `tests/db/test_set_aside.py`: a replay refused, its rows unchanged |
| Nothing runs `season` on a schedule | `contracts`: no CronJob for it in `infra/k8s` |
| Each batch of plays is written with the score, clock, players on court, statistics and the engine's notes, in one transaction that tells the API | `tests/test_live.py`: stopped at any second, loaded, finished identically; `tests/db/test_match.py`: a whole match read back, a turn undone whole, the API told of each that wrote and of no other |
| The live row holds fifteen figures for each player, in the order of `docs/live-statistics.json`, which the tests of both programs read | the database allows only fifteen for each player: `apps/api/test/database/live.spec.ts`; the same names in the same order in `player_match_statistics`: `finished.spec.ts`; `tests/test_live.py`, the order, and each figure counted again from the plays |
| A play is never written before it happened, nor changed | the database refuses it, and dates the writing itself: the engine gives no `written_at`; `live.spec.ts`, as the engine's role |
| The notes carry a version, which changes with what they hold; a release reads the previous version's notes, or goes out when nothing is being played | `tests/test_notes.py`, on the matches of `tests/notes`; that those are never changed once merged: review |
| What is saved of a match and cannot be one is refused, named and left as it is | `tests/test_notes.py`, damage at every place of the notes; `tests/db/test_set_aside.py` |
| A match over a minute late is played from now, and the time without an engine is a stoppage: nothing is dated in it | `tests/test_live.py`, each side of the minute; `tests/db/test_match.py` |
| At the final whistle the match is counted again from its plays, never from the running totals, and must agree before the result is written | `tests/test_result.py`: damaged plays and totals, each refused; `tests/db/test_final_whistle.py`: plays damaged in the database, the saved point kept |
| The live rows are removed and the finished row written in the same transaction | `tests/db/test_final_whistle.py`: a fault after each statement, a connection cut in the middle with a second engine waiting |
| A match three hours late or more is played whole, never shown live, in small batches after the live matches are committed | `tests/db/test_catch_up.py`: its order, its date, a batch cut in the middle, no time left, a fault |
| A forfeit is decided before the start: 20–0, no plays, no statistics | the database refuses another score, `matches.spec.ts`, but not plays beside it: `tests/db/test_match.py`; its odds: `tests/test_starts.py` |
| A fixture never changes once written: only the state, score and periods of a match do | `rights.sql`; `apps/api/test/database/matches.spec.ts`, as the engine's role |
| No loss by default during play: two players always remain | `tests/test_game.py`, a property test: teams of 2 to 12, most shots fouled; the database allows no fewer than four on court, both teams together |
| A player's fifth foul, or second technical or unsportsmanlike one, is the last; a team's fifth of a period and the next give two free throws; the ball stays with who had it after a technical or unsportsmanlike foul | `tests/test_fouls.py`; `tests/test_game.py`, every foul of 1,500 matches counted again from the plays |
| Only a failure shown to be local to one match makes it `no_result` while the others play; a shared or unknown failure stops the engine, alerts, and resumes from what was committed; never an automatic replay, an invented result or a forfeit; the saved point is kept | `tests/db/test_set_aside.py`: one match refused, damaged or failing, alone or among others; every match, six, or notes of another release; asked again by hand, once, never a forfeit, and failing again; alert rule, to write |
| Before writing: a club belongs to its championship's league or committee | `tests/test_championships.py`: a Breton club in Alsace |
| Before writing a result: a player in plays is on one of the two rosters, and on court for the right side | `tests/test_result.py`, `tests/db/test_final_whistle.py`, each with a stranger |
| Pools of 8 to 12, 13 to 15 only when the division has no other; national ones of ten | `tests/test_pools.py`, `tests/figures/test_every_championship.py` |
| A first season's national teams are the thirty strongest first teams, the ten best in National 1 | `tests/test_championships.py`, on teams worked out by hand; `tests/figures/test_every_championship.py` |
| Two teams of a club share a division only at the bottom of a department, or of a region when the department has no championship of its own; a pool only when no other is free; never national | the same two files; a second team as high as the first, also `season/checks.py` |
| Each team plays once a round, meets every other once at home and once away, and never plays twice in a weekend; two categories never start less than two hours apart | `tests/test_calendar.py`, `tests/figures/test_first_calendar.py` |
| The places up from a division are the places down from the one above, and fit the smallest pool | `tests/test_championships.py`, on numbers of pools worked by hand; the figures of three seasons |
| A birth year belongs to one category, counted from the year the season starts; no U21 for women | `tests/test_ages.py`: every birth year of a season |
| The first season's players keep the proportions of the three committees' entries, by age and gender, and every position is as common; the same clubs and season give the same players | `tests/test_players.py` |
| A player's level comes from the number alone and never changes | `tests/test_players.py`: three levels written down |
| A first season's rows are what the command works out from its clubs, and keep the same rules as the made-up ones | `make check-season`, by hand once it is written (`docs/operations.md`): `tests/figures/test_written_season.py` and the figures of a first season, read in its database |
| At a season's end, what a team's page announces (up, down, stays) equals what the next season does; during it, "in line for", never "promoted" | `tests/figures/test_next_season.py`, for two summers; the page's words, to write |
| A team not where its place said carries one of the eight reason codes, beside the record of a tie if there was one | `tests/test_movement.py`, an example of each worked by hand; `tests/figures/test_next_season.py`; the database allows only the eight |
| The ranking passes the same worked examples as the API | `tests/test_ranking.py`, on every file of `fixtures/ranking`, forwards and reversed |
| Figures add up: periods to the score, players' points to the team's, a side's plus-minus to what each basket is worth for every player it then has on court: five times the margin, unless it was short of players | figure checks on the seeded league, to write |
| The engine reports faults to Sentry | `tests/test_commands.py`: a failed start, a fault while it runs, in production mode too |
| How the matches stand and its delay are on `/metrics`, absent from an engine that does not hold the lock; the delay grows while a turn hangs | `tests/db/test_watch.py`, `tests/test_commands.py` |
| It is healthy only while its loop turns, and stops when asked | `tests/test_commands.py`, `images-check` |
| `match/game.py` plays a match without the database, with the chance it is given, and never past the time it is asked for | `tests/test_game.py`: in many steps or in one, alone or beside another |
| The ball, the free throws, the periods, the timeouts and the two clocks follow basketball's rules | `tests/test_game.py`, where they are written out again, on 300 whole matches |
| The coach changes players only before a period, during a timeout or before an inbound; from 2:00 in the fourth, two timeouts at most for each team | `tests/test_game.py`, in whole matches, and each side of 2:00 |
| The shot clock restarts from what stopped the play: an inbound never changes it, and a blocked shot gives no time back | `tests/test_game.py`, the clock worked out again from the plays |
| A side that takes back its blocked shot with six seconds or less shoots at once, and that shot goes in less often | `tests/test_game.py`, in whole matches; `tests/test_draws.py`, each kind of shot on 60,000 draws |
| The levels of the players on court move only the chance that a shot goes in, and nothing between equal sides | `tests/test_draws.py`, each kind of shot on 60,000 draws; `tests/test_game.py`, the same plays without the rule |
| Over a season the better team wins more often, and not too often | `tests/test_strength.py`, 40 made-up pools, on marks written before they were measured |
| Any change to the play updates the committed report of its averages, and the pull request says why each moved | `tests/test_season_sample.py`; the reason: review |
| The demo league and the journeys' data come from `season` with a few committees, no seed of their own | `boot-check.sh` and `make up` call `season` |
| Ruff clean | `engine` job |

Kept out of CI on purpose: the statistical acceptance of ADR 0008 (`tests/engine_acceptance.py`), run by hand when the engine's play changes.

## Read in review

- Every height of a season is measured on 1 September of its first year, stored with it: the database refuses another day. A registration copies the player's birth date, and the database works out from the two whether the height is ever public.
- The version of the sporting rules goes up when a rule that decides who moves changes. It is not the product's version, nor that of the live notes.
- The numbers that can be changed (the 24%, team sizes, forfeits) are in `shared/settings.py`, each with its source, not literals in code.
- A change to a season rule updates `docs/engine.md` and the `/season-rules` page in the same pull request.

## Library traps

From each library's documentation at the installed version. Checked 2026-12-24, pytest and psycopg's transactions again 2026-12-27.

**Python 3.14** (What's New, read 2026-12-24). Annotations are no longer evaluated eagerly: forward references need no quotes. `from __future__ import annotations` still works the old way and is deprecated; leave it out of new code. Code that inspects annotations uses `annotationlib.get_annotations()`. On Linux, `multiprocessing` now starts workers with `forkserver`, not `fork`: ask for `fork` explicitly if a worker relies on inherited state. `Path()` refuses extra keyword arguments. The free-threaded build is supported but optional; the image uses the default one.

**psycopg 3** (documentation, read 2026-12-24). Parameters are `%s` or `%(name)s`, never formatted into the string; identifiers through `psycopg.sql`. With parameters, a literal `%` is `%%`. `IN %s` with a tuple fails: `= ANY(%s)` with a list. `IS %s` fails: `IS NOT DISTINCT FROM %s`. On a default connection every operation opens a transaction, and a `with conn.transaction():` after it is only a savepoint: nothing is committed. Connect with `autocommit=True`; the block then commits or rolls back, and nested ones are savepoints. `with conn:` commits and closes the connection (psycopg2 only ended the transaction). Bulk rows through `cursor.copy()`. With parameters, one statement per `execute`; `SET` and `NOTIFY` take no parameters, use `set_config()` and `pg_notify()`.

**psycopg_pool 3.** Pass `open=` explicitly: opening in the constructor warns, and the default will change. `check=ConnectionPool.check_connection` tests a connection before handing it out. `with pool.connection()` commits or rolls back at the end and returns it.

**prometheus_client 0.27** (documentation, read 2026-12-24). Every metric registers in the global `REGISTRY` when it is created, and a second metric with the same name raises `ValueError`: create metrics at module level, never in a function called twice. Tests pass their own `CollectorRegistry()` or `registry=None`. Multiprocess mode, needed only if several processes serve one `/metrics`: `PROMETHEUS_MULTIPROC_DIR` is set by the start-up script, not from Python, and the directory is wiped before each start; a fresh registry with a `MultiProcessCollector` is built per scrape; Info, Enum, `set_function` gauges and custom collectors do not work there, and a gauge picks a mode (`livesum`, `max`, ...).

**sentry-sdk 3** (source of 3.1.0, read 2026-12-28). `data_collection` replaces `send_default_pii`: every category left out is collected, the variables of each stack frame included. A line logged as an error is no longer a report: `LoggingIntegration(event_level=logging.ERROR)` makes it one.

**pytest 9** (fixtures page and changelog, read 2026-12-27). A fixture is function-scoped unless it says otherwise. A yield fixture that fails before its `yield` runs no teardown: open the connection or transaction last, just before `yield`, and give each resource its own fixture. Teardown runs in reverse order of setup. A fixture wider than a function is not an instance method of a test class (deprecated).

**Hypothesis 6** (API reference, read 2026-12-24). A function-scoped fixture runs once for the whole test, not once per example, and `@given` fails the `function_scoped_fixture` health check when it sees one. Use a module- or session-scoped connection and open a transaction inside the test body, rolled back per example; do not suppress the check. The default deadline is 200 ms per example outside CI (none on CI), so a test can pass in CI and fail locally: a test that writes PostgreSQL sets `deadline=None` or a measured value.
