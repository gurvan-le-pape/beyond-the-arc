# Data Pipeline

> How Beyond The Arc's data is produced: static seeding via SQL, season generation, match simulation, and the long-running scheduler that ties it all together.

---

## Overview

Beyond The Arc's data comes from two distinct sources handled in two different ways:

**Static data** — the real-world competition structure (leagues, committees, clubs) is seeded via SQL files.
This data changes rarely and benefits from being human-readable and directly inspectable.

**Dynamic data** — teams, players, championships, match schedules, match results, statistics, and shot charts are all produced by a Python pipeline. This runs as the `scheduler`: a Deployment of one replica in production, a Compose service locally, started with the application and running indefinitely.

The pipeline is entirely self-contained: it connects directly to PostgreSQL via psycopg3, with no dependency on the NestJS backend. The NestJS API only ever reads from the database — it plays no role in data generation.

---

## Architecture

```
┌───────────────────────────────────────────────────────────┐
│                     scheduler service                     │
│                                                           │
│  run_scheduler.py                                         │
│       │                                                   │
│       └── Scheduler                                       │
│               │                                           │
│               ├── setup_season() (once per season)        │
│               │       ├── teams + players                 │
│               │       ├── championships + pools           │
│               │       └── match schedule                  │
│               │                                           │
│               └── poll loop (every 60s)                   │
│                       └── MatchGenerator                  │
│                               └── MatchSimulator          │
│                                   └── LiveMatch           │
│                                       ├── Coach ×2        │
│                                       ├── state_machine   │
│                                       └── EventGenerator  │
└───────────────────────────────────────────────────────────┘
                        │
                        ▼
                  PostgreSQL
```

---

## Static data — SQL seeding

The organisational hierarchy (leagues, committees, clubs) is loaded by the `1_seed_static_data` Prisma migration, applied together with the schema by `prisma migrate deploy`. It covers metropolitan France only.

The seed was written for the schema of its time, so it also inserts regions, departments and gyms. On a fresh database the migrations after it fold each region into its league and each department into its committee, and drop the gyms (see [History](./data-model.md#history)). `build_migration.py` still writes that shape: `1_seed_static_data` has to stay valid against the schema that precedes it.

**Provenance**

This isn't hand-authored placeholder data — it's real French basketball organisational data, scraped from FFBB's public site (`competitions.ffbb.com`) by `scripts/ffbb-import/`:

1. `scrape.py` crawls every metro league, committee, and club page (~4480 pages, at the 1 req/s their `robots.txt` asks for) and pulls name, address and gym info out of each page's embedded Next.js data — not phone numbers, emails or the people a page names, which the site leaves to FFBB's own pages — checkpointing progress to `ffbb_data/*.jsonl` so an interrupted run resumes instead of restarting. A crawl that finished is not resumed: the next run clears those files and `geocode_cache.json`, and fetches everything again. If only `build_migration.py` failed, rerun it alone rather than the whole target.
2. `build_migration.py` positions each club via the French government's BAN API (`api-adresse.data.gouv.fr`; see *Club positions* below), resolves each club's department from its own postcode (not a committee-wide guess — see below), and regenerates `1_seed_static_data/migration.sql` from scratch, sorted for readability.

Run both via `make refresh-static-data` (host-side, not Docker — takes roughly 1h20, dominated by the crawl-delay). It's a rare, occasional operation for refreshing the organisations as they drift, not something CI or `make up-dev` ever triggers on its own.

**Club positions** (`gym_positions.py`). A club sits on its gym's street, from the gym's postal address. The match must be a street or a house number in the address's postcode, with a BAN score of at least 0.75, and either in the commune of the club's address or within 15 km of it. Anything else leaves the club at the centre of its commune. A club whose own address has no commune needs a gym in its committee's department. Two lists in the script are kept by hand: gyms farther away that are known to be right, and Monaco, which BAN does not cover. The gym's name is never geocoded, since it matches namesakes in other departments, and neither is the club's own street, which can be a volunteer's home. Positions are precise to the street, rarely to the building, and clubs sharing a gym or a commune centre share a point.

The seed placed every club at the centre of its commune; `20261125120000_club_positions_from_gyms`, written by `build_migration.py --positions PATH`, and `20261125130000_club_positions_by_hand`, move them. They only move a club still at its seeded position, so they leave a refreshed seed's positions alone.

**Entries that are not clubs.** FFBB lists its committees' own entities, tournament bracket slots, territories, selections and joint teams among its clubs. `excluded_clubs.csv` names the ones the platform leaves out, by FFBB code and with the reason; a joint team is listed when its member clubs are found in the list, or when its name carries a category. The list is kept by hand, and a name pattern is never enough to add to it: many real clubs are called *entente*. `20261125140000_remove_fake_clubs` removes them after the seed, and `build_migration.py` leaves them out. `20261125150000_renumber_clubs` then numbers the clubs left from 1. A fresh database inserts them in another order, so the id of a given club differs between databases; its FFBB code does not.

**The environment they run in is built by `make venv`**, which `refresh-static-data` depends on, from the pinned `scripts/ffbb-import/requirements.txt`. That target exists because the two scripts import `requests` and the venv is gitignored: before it, the documented command called `venv/bin/python3` on a directory no clean clone had, against a dependency declared in no manifest anywhere. Both Python manifests here — the scraper's and the scheduler's (`apps/scheduler/requirements.txt`) — pin every version exactly, transitive dependencies included, and each file carries the command that regenerates it. `.python-version` at the repo root names the interpreter, matching the `python:3.14-slim` the scheduler image is built from.

Pinning the scheduler's half is not housekeeping: that image generates every match, stat and shot chart in the product and `faker` names the players, so an unconstrained `faker` meant two builds of the same commit could produce different data generators. The other requirement had already drifted without anyone deciding to — the code was written against psycopg 3.2, and `>=3.2` has been installing 3.3.x since December 2025.

**A refresh only reaches a database that has never applied `1_seed_static_data`.** `build_migration.py` regenerates that migration in place, and `prisma migrate deploy` ignores an edit to a migration it has already applied ([`data-model.md`](./data-model.md)). So a fresh environment (a new dev box, a rebuilt VPS, a restore) picks the new data up and every existing one, production included, silently keeps the old. Nothing reports the divergence, which is why the `contracts` CI job blocks the edit by default. Landing a refresh takes two deliberate steps: `[refresh-static-data]` in the PR title, and the catch-up SQL in the PR body so the same change can be applied to production by hand.

Fill rates reflect what FFBB itself publishes, not scraper gaps (the crawl has zero parse errors across all pages). Of the 3,804 clubs, 3,093 sit on their gym's street, 677 at the centre of their commune, and 34 have no position (see *Club positions* above). A small number of committees genuinely cover two departments where club counts are too low to justify a standalone one (e.g. Aube/Haute-Marne) — since a committee carries exactly one department (see [`data-model.md`](./data-model.md#organisations)), these are split into one committee row per department rather than collapsed into one, each keeping the shared address.

The generated `clubs` INSERT resolves `gym_id`/`committee_id` via a single set-based join against `gyms`/`departments`/`committees` (matching by business key: code or name), not a correlated subquery per row. That distinction matters: an earlier per-row-subquery version of this same statement (~4368 rows × 3 lookups each) caused a real production incident applying this migration — sustained CPU/disk load severe enough to require a hard power-cycle. Adding indexes on the looked-up columns didn't fix it; the per-row execution pattern itself was the problem. Don't reintroduce correlated subqueries here for a "simpler-looking" diff.

The split between SQL and Python is a deliberate choice: static reference data that a developer might want to inspect or patch directly belongs in SQL, while anything that involves logic (randomness, scheduling, simulation) belongs in Python.

The database schema and modelling decisions are covered in → [`data-model.md`](./data-model.md)

---

## Scheduler — entry point

`run_scheduler.py` is the service entry point. It initialises the connection pool, then hands off by the `ENGINE_MODE` environment variable: `live`, the default, to the live engine ([below](#live-engine)), which plays matches as time passes ([ADR 0008](./adr/0008-live-match-engine.md)); `batch` to `Scheduler`, described in the rest of this section. Both set up the season the same way.

`Scheduler` does two things on startup, then enters a poll loop:

1. **Recover stuck matches** — any match left in `generating` status from a previous crash is reset to `scheduled` so it will be retried. This makes the service safe to restart at any time.
2. **Ensure season setup** — calls `season_generator.setup_season()`, which is idempotent (see below).

After startup, it polls the database every 60 seconds for matches whose `starts_at` has passed and dispatches them for generation via a `ProcessPoolExecutor` (8 workers by default) — separate processes, not threads, since match simulation is CPU-bound and would otherwise be serialised by the GIL.

### Stopping

On `SIGTERM` the scheduler finishes the poll in progress, lets the workers finish the matches already handed to them (at most 17: 8 running and 9 queued) and exits `0`. The other claimed matches stay `generating` until the next start resets them. During startup it exits at once: PostgreSQL rolls back the league being set up, and the next start sets it up again. Compose allows 30 s (`stop_grace_period`) before it kills the container; on two cores the stop takes about two seconds between polls. A poll claims every due match in one `UPDATE … RETURNING` (`claim_due_matches`), so even a poll that claims 97,000 matches is a single statement, about 2 s on a development machine.

### Match status lifecycle

```
scheduled → generating → completed
    ↑           │        ↘ failed
    └───────────┘ on restart, or when the database went away
```

Every write names the status it expects, so a match that has moved on is left alone. A second run of a match, from a worker still going when a restart handed the match back, cannot replace its result: `update_match_result` raises and that run's transaction rolls back.

A match interrupted by the database (a restart, a lost connection: psycopg's `OperationalError`) goes back to `scheduled`, and the next poll generates it. If the database is still down at that point the match stays `generating`; the next poll fails too, which ends the process, and the restart resets it. Any other error marks the match `failed`.

`failed` matches are not retried automatically — they require manual inspection. This is intentional: a failed match most likely indicates a data integrity issue rather than a transient error. On production the *Matches Failed* alert reports it; the scheduler's log has the traceback, and setting the match back to `scheduled` has the next poll generate it.

---

## Live engine

`engine.py`, the default (`ENGINE_MODE=live`): the runtime of [ADR 0008](./adr/0008-live-match-engine.md). Both clusters run it, and so does a fresh clone: on an empty database it sets the season up and replays its past, so every page has data. Production switched with the regeneration of its season (`20261220170000_regenerate_season`), which empties the generated tables for the engine to set the season up again and replay its past: every match more than 3 hours past is played whole, its events dated from its kickoff and inserted when written.

**Start.** It resets any `generating` match, sets up the season, then opens its own connection and takes a session advisory lock on it (`pg_try_advisory_lock`). A second engine waits for the lock and writes nothing. It then rebuilds every `live` match from its events (`LiveMatch.resume`) and pauses it until now (`stop_until`): the time it was down is a stoppage, not play.

**Tick, every 5 seconds,** at the database's clock (`clock_timestamp()`):

1. **Tip off** the `scheduled` matches that are due. A match due less than a minute ago tips off at its kickoff; one due up to 3 hours ago, missed during an outage, tips off now; an older one is played whole in this tick, its events dated from its kickoff, at most 200 a tick, so a backlog such as a regenerated season never holds up the live ones. A forfeit is drawn at tip-off, as in batch mode.
2. **Advance** every live match to one second before now (`seconds_until`): events in a second are a millisecond apart, and none may be dated after the instant it is written.
3. **Write**, in one transaction: the new matches go `live`, every new event goes in with one `COPY`, all with `inserted_at` = the tick's instant, and each match at its final whistle goes `completed`. Its result, box score and period scores are computed from its events as stored, read back and replayed in the same transaction, not from the engine's memory. A blocked shot's category, which no column holds, is read from its stored location (`shot_zone`).

If that transaction fails, the engine writes the tick again one match per transaction, and a match that still fails goes `failed`, without holding up the others. A lost connection ends the process instead, which releases the lock; the restart rebuilds the live matches.

```
scheduled ──tip-off──▶ live ──final whistle──▶ completed
    │                    │
    └─forfeit at tip-off─┼──────────────────▶ completed
                         └─write failed─────▶ failed
```

A local load test, 4,600 matches kicking off together (the busiest slot of the 2026-27 season) ticked every 5 s against PostgreSQL 18 on a development machine: median tick 59 ms, 95th percentile 201 ms, slowest 986 ms (ticks that complete many matches at once), all 4,600 completed.


**Playing matches now, on staging.** Matches are played on weekends only, so showing one live on a weekday (an interview, a rehearsal) brings real ones forward. `demo.py` picks a pool of a category and gender whose earlier matches are all completed and moves its next matchday's kickoff to the start of the minute after next; the engine then plays it like any other:

```bash
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n bta exec deploy/scheduler -- python -m demo
BTA_CLUSTER=staging infra/k8s/k.sh kubectl -n bta exec deploy/scheduler -- python -m demo --category U18 --gender female
```

They are the season's own matches, a few days early: the pool plays its following matchday at its usual slot, so no team plays twice in a week, and its standings run ahead of the rest of its championship until the weekend. The command refuses to run unless `DEMO_ALLOWED=true`, which only staging's overlay sets (`infra/k8s/app/staging`): on production every match is played at its scheduled time.
---

## Season generator

`setup_season()` (`generation/season_generator.py`) runs once per season and builds the entire competition structure from scratch. It is **idempotent**: each league is set up in one transaction, and a league that already has teams in this season's championships is skipped, so an interrupted run resumes at the first league it had not committed.

`SEASON_LEAGUE_IDS` limits it to some leagues, as ids separated by commas (`5,2`); unset, every league gets a season. The other leagues keep their committees and clubs, without teams or matches. An empty value, a value that is not a number or an unknown id stops the scheduler at startup. It only chooses which leagues are set up: a league that already has its season keeps it, and its matches are still played. The dev stack takes it from `.env`.

For each league, then each gender and category:

### 1. Entries

For each committee in the league, clubs are fetched from the database (seeded via SQL) and drawn into slightly more entries than there are clubs, so some clubs field several teams, numbered from 1 within the club.

### 2. Championships, divisions, and pools

Entries are split **80/20**:

- ~80% compete at **committee level** (departmental championships)
- ~20% are promoted to **league level** (regional championships)

Only first teams (`number == 1`) are eligible for league level — reserve teams always stay at committee level.

The `compute_divisions_and_pools` utility then determines how many divisions and pools are needed given the entry count, capping at 12 teams per pool and 4 pools per division. Championships and pools are inserted, then each pool's teams: a team is created in its pool, so it takes its category, gender and season from the championship — see [Teams](./data-model.md#teams) in the data model doc. Each team gets 12 players with French names generated via `Faker("fr_FR")`, using gender-appropriate first names, and a roster that covers every position.

### 3. Match schedule

For every pool, a full **round-robin schedule** is generated — one home leg and one return leg. Each matchday is played on a weekend, starting from the configured season start week, at its category's slot (Paris time): U11 Saturday 13:30, U13 Saturday 15:30, U15 Saturday 17:30, U18 Sunday 10:30, U21 Sunday 13:30, and seniors Saturday 20:30 or Sunday 15:30, half the pools each. The slots are two hours apart and a match lasts under 1h45, so the live engine plays one category at a time, about 4,000 matches at most (`CATEGORY_SLOTS` in `utils/schedule_utils.py`).

Match shells are inserted into the database with `status = 'scheduled'` and a `starts_at` tip-off instant. They have no result yet — the scheduler will fill them in as their tip-off arrives.

### Idempotence

The database does not reject a duplicate championship (see [Championships](./data-model.md#championships)), so the generator is what keeps a league from being set up twice. Its check is the league's own teams: if any team of the league's clubs sits in a championship of the current `SEASON_YEAR`, the league is done. Because the whole league commits at once, a league either has all its teams or none, and a crash mid-league leaves nothing to skip over. A new `SEASON_YEAR` finds no teams in its championships, so every league is set up again for the new season.

---

## Match generator

`MatchGenerator` is called by the scheduler for each due match. It orchestrates the full simulation and persistence of a single match.

### Sequence

1. **Draw a forfeit** — before anything else, `draw_forfeit` decides whether one side forfeits, at the rate `FORFEIT_ODDS` sets for the championship's level. A forfeited match is not played: it is written as 20–0 to the side that turned up (`FORFEIT_SCORE`), with `forfeit = true`, no events, no period scores and an empty box score, and generation stops there.
2. **Load players** — fetch home and away players from the database.
3. **Simulate** — `MatchSimulator` plays the full match event by event, in four quarters, through a `LiveMatch` advanced to the end in one call. Each side's `Coach` makes its substitutions as the clock reaches them; every substitution becomes its own `substitution` event naming the player leaving and the player coming on.
4. **Overtime** — if the score is level at the final buzzer, the fives on court play five-minute overtime periods until it is not. Draws do not exist in basketball, and `no_draws_allowed` rejects one.
5. **Box score** — `compute_box_score` tallies each player's counters from the events and adds their playtime intervals, into one object keyed by player id. `compute_period_scores` adds up each side's points per period, closing a period on each `quarter_end`.
6. **Persist** — the result (scores, overtime, forfeit flag, box score, period scores) in one `UPDATE` of the match, then the events in one batched insert, each with its shot location and its players.

The entire persist step runs within a single transaction. The caller (`Scheduler`) commits on success or rolls back and marks the match `failed` on error.

---

## Match simulator

`MatchSimulator` drives the game using a **finite state machine** whose tables, `GAME_STATES` and `TRANSITION_EVENTS`, are in `simulation/tuning.py`. Every number that shapes how a match plays lives in that one module: the state machine's weights, free-throw and assist rates, the clock seconds each state takes, the position weights and the player level range. Change a value there, then run `python -m tests.season_sample --write`: the committed report `tests/season_sample.txt` changes, and `test_season_sample` fails until it does, so the pull request shows how every average moved.

### States

| State          | Meaning                                        |
| -------------- | ---------------------------------------------- |
| `possession`   | A team has the ball and is advancing           |
| `shot_attempt` | A shot is being taken                          |
| `rebound`      | The ball is loose after a miss or a block      |
| `dead_ball`    | Play is stopped (foul, violation, turnover)    |

### Transitions

Each state defines weighted probabilities to the next state. For example, from `possession`:

- 77% → `shot_attempt`
- 23% → `dead_ball` (turnover, foul, etc.)

A shot's event is emitted on the way out of `shot_attempt`, and the state it goes to says how it ended: a missed or blocked shot goes to `rebound`, a made one to `possession` for the other team, and a shooting foul to `dead_ball`. The top of `match_simulator.py` walks through one possession.

Each transition also carries a list of possible events, each with a relative weight: its chance is its weight over the total of the list, which need not be 1. From `possession` → `dead_ball`, for example, the weights add up to 0.92, so a steal (0.33) is drawn 36% of the time and a travel (0.06) 6.5%.

Some event categories have sub-events with their own weighted selection — for instance, a 2-point shot attempt resolves into either interior (`int`) or exterior (`ext`), then into specific shot types (layup, dunk, fadeaway, pull-up jumper).

### Event generation

`EventGenerator` resolves each event type into an `Event` (`records.py`, beside `Player` and the `SimulationResult` a match returns) with:

- **Players** — at most two, by the roles its type names in `EVENT_PLAYER_ROLES` (`event_rules.py`): the main player (shooter, fouler, rebounder, stealer, the player leaving on a substitution) and the other (assister, victim, blocker, the player coming on), drawn from the players on court at that moment, weighted by position and level. They are written to `player_id` and `other_player_id`.
- **Shot location** — for all shot events, a `(x, y)` coordinate is generated on a FIBA half-court (15m × 14m), written to `shot_x` and `shot_y`. The location is constrained by shot type: interior shots land in the paint, three-pointers are sampled along the arc radius with a small variance, mid-range shots fall between the paint and the three-point line. A shot also carries its category (`two_int`, `two_ext` or `three`), which is not persisted: the box score counts a blocked shot under it, since `blocked_shot` is one type for every category.

An event has no text: the frontend writes its own sentence, in the reader's language, from the event type and its players.

### Game clock

The clock advances by a randomised number of seconds per state:

- `possession`: 10–15 seconds
- `shot_attempt`: 2–5 seconds
- `rebound`: 1–3 seconds
- `dead_ball`: 0 seconds (instantaneous)

A 24-second shot clock is tracked separately and resets appropriately on turnovers, made baskets, defensive rebounds, and certain fouls. A shot clock violation is triggered if it reaches zero.

### Wall clock

A second clock, the wall clock, measures the time since tip-off, and runs on while the game clock stands still. Each event's `occurred_at` is on the wall clock; its `period` and `clock_seconds` are on the game clock. The stoppages, all in `simulation/tuning.py`:

- every whistle (the `dead_ball` state): 10–25 seconds until the inbound
- each free throw: 10–20 seconds; each is shot on a tick of its own, when the wall clock reaches it
- a made basket in the last two minutes of the fourth quarter or of an overtime: 3–8 seconds, as FIBA stops the clock then
- each timeout: 60 seconds
- 2 minutes between quarters and before each overtime, 15 at half-time

A team has the timeouts FIBA gives it: two in the first half, three in the second, one in each overtime. Its coach calls one only right after the other side scores, once that side has scored 5 points in a row, and then 9 times in 10; a timeout ends the run. A `timeout` event names no player: it names its team, `team_id` in the database, `teamId` in the API. Teams call about 6 timeouts a match between them, and a match lasts 89 minutes on average (5th–95th percentile 83–95, over 1,000 simulated matches).

---

## Playing a match forward

`LiveMatch` (`simulation/match_simulator.py`) holds one match's state and plays it forward on request: `advance(second)` plays every tick that starts at or before that second of wall-clock time since tip-off, closes every period whose buzzer it reaches, and returns the events this produced, none later than `second`. Advancing in steps or in one go makes the same random draws in the same order, so with the same seed both give the same match (`tests/test_live_match.py`). The batch scheduler advances each match to its end at once; the live engine of [ADR 0008](./adr/0008-live-match-engine.md) will advance every live match a few seconds at a time.

`LiveMatch.resume` rebuilds a match from its stored events, for the engine to play on after a restart. Every step of the simulator is a random decision followed by a `_record_*` method that applies it and draws nothing; resuming replays each stored event through those same methods, so the score, period, timeouts, pending free throws, possession, and each player's minutes come back exactly as they were after the last event (`tests/test_resume.py`). The starting fives are not stored: they are recomputed from the rosters, which depend only on player ids and positions, and no match changes them. What happened after the last event, and the random generator's state, are not rebuilt: play resumes from the last event with fresh draws. `stop_until(second)` then holds the game clock until the engine's restart, so the time the engine was down is a stoppage, not play.

## Coach

Each side has a `Coach` (`simulation/coach.py`). The coach starts the best player at each position (by player level) and gives the rest of the roster target minutes in order of level, from 29 for a starter down to 2 for the twelfth man. Every two to four minutes they take off whoever is furthest ahead of their target and send on whoever is furthest behind, keeping exactly 5 players on court.

Each change is decided when the match clock reaches it, from the minutes played so far: nothing about a player's minutes is fixed before the match gets there. The rotation stops at the end of regulation, so the fives on court then play every overtime period. A change due exactly on a quarter's buzzer is made after it, in the break. At the final buzzer the coach's stints become each player's `playtime_intervals` in the box score.

---

## Database layer

All database access in the pipeline is handled by three repository modules (`match_repository`, `team_repository`, `championship_repository`), each following the same discipline: **no business logic, pure SQL in, data out**. Cursors are passed in from the caller, keeping transaction control in the hands of the generator and scheduler rather than the repositories.

A connection pool (`psycopg.pool.ConnectionPool`) is initialised once per worker process at startup. Each worker process manages its own pool — no sharing across processes.

Bulk inserts — scheduled matches, teams, players and a match's events — use `executemany`, which psycopg 3 pipelines; teams pass `returning=True`, because the players and the schedule need their ids. The box score goes in as one JSONB value (`psycopg.types.json.Jsonb`) on the match's result update.

---

## Configuration

| Parameter          | Location                      | Value                            |
| ------------------ | ----------------------------- | -------------------------------- |
| Season year        | `config.py`                   | `2026-2027`                      |
| Season start       | `config.py`                   | Week 39, 2026                    |
| Categories         | `config.py`                   | U11, U13, U15, U18, U21, Seniors |
| Genders            | `config.py`                   | male, female                     |
| Simulator tunables | `simulation/tuning.py`        | State machine weights and event lists, rates, clock seconds, position weights |
| Forfeit odds       | `config.py`                   | 1.5% departmental, 0.5% regional, 0.1% national |
| Forfeit score      | `config.py`                   | 20–0                             |
| Poll interval      | `scheduler.py`                | 60 seconds                       |
| Worker processes   | `scheduler.py`                | 8                                |
| Engine mode        | `ENGINE_MODE` (environment)   | `live` (default) or `batch`      |
| Engine tick        | `engine.py`                   | 5 seconds; live window 3 hours; 200 reconstructed matches a tick at most |

---

## Known limitations

**Data is simulated, not real.** All match results, player statistics, and shot charts are produced by the simulator. The competition structure (leagues, committees, clubs) reflects the real French basketball hierarchy, but the gameplay data is synthetic.

**Static data covers metropolitan France only.** Overseas regions/departments/clubs (DROM, COM, TAAF, Nouvelle-Calédonie, Polynésie) aren't seeded — the platform doesn't model them. Within metro France, 34 of the 3,804 clubs have no address at all in what FFBB publishes, so they have no position and are not on the map.

**No retry for failed matches.** Matches that fail generation are marked `failed` and left for manual inspection. An automatic retry with backoff would be a reasonable improvement.

**Shot clock precision.** The shot clock implementation is an approximation — it advances with the game clock rather than independently. This is sufficient for generating plausible data but does not accurately model real shot clock mechanics.
