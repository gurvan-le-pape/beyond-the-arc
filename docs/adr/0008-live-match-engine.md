# 0008. A match engine that plays matches live, on the wall clock

- Status: Accepted
- Decided: 2026-12-18 (#1141)

## Context

The scheduler plays a match in one go. Every 60 seconds it claims the matches whose
`starts_at` has passed (`scheduled → generating`). A pool of eight processes simulates each
one in about 3 ms (2,000 matches in 6.0 s on one core, measured 2026-12-18), then writes the
result, the box score, the period scores and the match's ~348 events in one transaction
(`→ completed`). An event's `occurred_at` is `starts_at` plus its game second, and the
backend and the frontend read the game clock back from it (`docs/boundary.md` §1).

That design has four faults:

- **Nothing is ever in progress.** A match that starts at 19:00 is over at 19:00:01, with
  its play-by-play already stored. No live score or live page can exist, because no live
  match does.
- **The timestamps say something false.** Events dated over 40 minutes all existed before
  the first of them "happened".
- **The rotations are decided before tip-off.** `playtime_generator` plans every
  substitution for the 40 minutes, so a player's minutes are fixed before the match is
  played.
- **The writes come in bursts.** Production holds 526,847 matches this season across six
  weekend slots of ~4,000 matches each (4,585 at the busiest instant). Each slot writes
  ~1.4M event rows within minutes, about 450–550 MB of WAL (Prometheus, 12–13 Dec 2026), and
  every cache goes stale at once.

A live product (`product-direction.md`, Wave 1) needs matches that are actually played as
time passes. Two shortcuts were rejected before this record. Precomputing the season and
revealing it over time, and simulating at kickoff then revealing events where
`occurred_at <= now()`, both store the result before the match is played. Committing once
per period (D1 option 2 of the roadmap) is paced by nothing and stays at period granularity.

The volumes, measured on production on 2026-12-18 (read-only): `match_events` holds 105.8M
rows in 11 GB, the database 12 GB, the node's disk 47 of 75 GB. The node runs at 23% CPU and
66% memory (ADR 0001's ceiling is 75%). The season ends on 2027-02-21, at about 180M events
and 19 GB.

## Decision

### Honesty, as an invariant the database enforces

- **Randomness is drawn when the play happens.** Production stores no seed: a seed stored
  at kickoff would make the whole match computable in advance. Seeds exist only in tests.
- **Every event records when it was written.** `match_events.inserted_at` defaults to
  `now()`, and the CHECK `match_events_not_ahead` requires `occurred_at <= inserted_at`. An
  event can be written late, never ahead of the moment it describes.
- **The coach decides live.** A substitution is chosen during the match, by the pacing rule
  the rotation already uses (whoever is furthest ahead of their target minutes goes off),
  computed from the minutes played so far.

### Time

- **Matches have a realistic length.** The simulator models stoppages: timeouts, breaks
  between quarters, half-time, and the clock stopping on fouls and free throws. A match
  lasts about 1h30–1h45 of wall time.
- **The game clock is stored, not derived.** Each event carries `period` and
  `clock_seconds` (time left in the period), written by the engine. `occurred_at` is the
  wall-clock instant the event happened. Boundary §1 (timestamp equals game clock) stops
  being true, and with it the period lengths mirrored between Python and TypeScript.
- **Kickoffs are staggered by category, weekends only.** Youth categories on Saturday
  afternoon, seniors on Saturday evening and Sunday afternoon, following French amateur
  practice. Nothing is scheduled on weekdays. Fixing the exact slots is part of the
  schedule's pull request.

### Runtime model

- **One process, one synchronous tick loop.** Every 5 seconds, the engine advances every
  `live` match to `now()` and tips off the `scheduled` matches that are due. No process
  pool, no async, no actors. The work is small: about 3 ms per match spread over ~1,200 ticks.
  Even a 4,500-match slot costs a few tens of milliseconds of CPU per tick.
- **One transaction per tick.** It inserts the tick's new events with `COPY` and makes the
  status changes. If it fails, the engine replays that tick one match at a time, each in
  its own transaction, so a single faulty match ends `failed` without stopping the others.
- **The live score is derived from the events**, not stored on the match. It is computed
  on read, following the platform's "derive rather than store" rule, until a measurement
  shows it cannot be.
- **The final whistle writes the result.** The scores, the box score and the period scores
  are computed from the match's events read back from the database, not from the engine's
  memory, and written in the same transaction as the last events (`live → completed`).

### State

```
scheduled ──tip-off──▶ live ──final whistle──▶ completed
    │                    │
    └─forfeit at tip-off─┼──────────────────▶ completed
                         └──any other error──▶ failed
```

- `live` is added to `matches_status_check`. `matches_result_iff_completed` and the other
  CHECK constraints stay as they are: a live match has no stored result.
- `generating` stays allowed until no running release writes it (Rollout, step 5).

### Failure and recovery

- **State is rebuilt from the event log.** On start, the engine reads each `live` match's
  events and folds them into its state: score, fouls, who is on court, possession, period
  and clock. About 350 rows per match.
  - **Lost:** what happened between two events, such as a possession half brought up. The
    match resumes from a fresh possession after its last event.
  - **Not kept:** the random generator's state. Play resumes with fresh randomness.
  - **No snapshot table:** a snapshot per match per tick would mean ~4,000 row updates
    every 5 seconds, each rewritten, vacuumed and archived, to save a fold of 350 rows.
  - **Amended 2027-01-01:** the next version of the site saves the state after all, in one row
    for each live match, with its score and statistics: the same rules would otherwise be
    written three times, to play, to replay and to add up in the API. The cost that ruled it out
    is small, 0.5 kB of notes a match; 4,500 matches take about half a second of each turn on a
    developer's computer. A restart loses what was not written yet, and nothing else
    (`docs/engine.md`).
- **After downtime, a live match is paused, not fast-forwarded.** The time the engine was
  down is a stoppage: the clock resumes where the last event left it, and the final
  whistle comes later. Nothing is written as if it had been seen when it was not.
- **A match due during a short outage tips off late.** A scheduled match tips off when
  the engine reaches it, as long as its kickoff is less than 3 hours past (longer than any
  match).
- **An older match is reconstructed.** If its kickoff is more than 3 hours past, the
  engine plays it from start to finish in one tick, with the same code. Its events are
  dated from its scheduled kickoff and written now. The CHECK still holds, and
  `inserted_at − occurred_at` tells a reconstructed match from one played live. This is
  how the regeneration fills the season's past.

### One engine at a time

- The engine takes `pg_try_advisory_lock` on its writing connection and writes only
  through that connection. If the connection drops, PostgreSQL releases the lock, the
  engine exits and restarts. A second engine waits for the lock and writes nothing.
- The Deployment keeps `strategy: Recreate`. The lock is what holds when Recreate does not:
  an engine started by hand, or a pod that lingers.
- **Where it stops:** one engine, one node. Past that, matches would be split by
  `id % N`, each part with its own lock and engine. Nothing is built for it.

### Language and stack

- **Python stays.** The runtime model needs one process with a little CPU, which any
  language gives. A port to TypeScript would replace the random generator and the
  simulator's whole calibration and gain nothing measurable. The largest duplicate across
  languages, the period lengths, goes away with the stored clock.
- psycopg 3 (`COPY`), `prometheus_client` for metrics, in the scheduler's image and
  Deployment. No new service: PostgreSQL stays the only coordination point.

### Delivery to the browser

- **Polling, not a stream.** The live views poll the API every 5 seconds (TanStack Query
  `refetchInterval`). The live routes send `Cache-Control: public, s-maxage=5` and skip the
  API's in-memory cache, and a Cloudflare cache rule caches them at the edge. Viewers of one
  match then cost the node one request per 5 seconds. Worst-case lag is about 15 seconds:
  a 5 s tick, 5 s at the edge, a 5 s poll.
- To verify on staging, not assumed: that Cloudflare honours a 5-second `s-maxage` on this
  plan. Checked on 2026-12-18: `/api/*` is not behind the managed challenge that covers
  `/en/players/…` and `/en/matches/…`, so a background request is not blocked.
  **Verified 2026-12-19:** on staging, two requests for a live match 4 s apart got
  `cf-cache-status: EXPIRED` and then `HIT` with `age: 4` and the first one's
  `x-request-id`, so the API answered once. A finished match is `BYPASS`.
- **SSE or WebSockets** come back only if a measurement shows polling falls short. Behind
  Cloudflare they need a heartbeat under ~100 s and an uncompressed stream, and they hold
  a connection per viewer on one node.

### Database roles

- The engine gets its own role: `INSERT` on `match_events`, `UPDATE` on `matches`, and
  what season setup writes. The API's role loses every write grant on match data, so "the
  API never writes match data" is enforced by PostgreSQL, not just by the code. Wave 2 will
  grant the API its own user tables.

### Proof

The simulator's behaviour shows only in aggregate, and a new random stream cannot
reproduce `tests/season_sample.txt` byte for byte. The criterion is set before the engine
is written:

- **Box-score averages.** Run 2,000 matches on the current simulator and 2,000 on the new
  one. For each per-team, per-game average in the season sample, the two means must be
  equivalent within max(3% of the current mean, 0.15), by a two one-sided test (TOST) at
  95%.
- **Distributions.** The overtime rate within ±1.5 percentage points, and the
  distributions of total points and winning margin not different by a two-sample
  Kolmogorov–Smirnov test at p ≥ 0.01.
- **Calibration.** The harness first runs the current simulator against itself with two
  different random streams. If that comparison can fail, the margins are wrong, and they
  are fixed before the new engine is compared.
- **New event types,** such as timeouts, are excluded from the comparison and reported
  separately.
- **Amended 2026-12-18:** calibrated to **5%**, not 3%. At 3%, the current
  simulator against itself failed 2 of 21 runs on `three_points_made`; at 5%, 0 of 40.

### Observability

- **Metrics:**
  - `engine_tick_lag_seconds`: now minus the instant the last tick advanced to.
  - `engine_tick_duration_seconds`.
  - `engine_live_matches`.
  - `engine_events_written_total`.
  - `engine_lock_held`.
- **Alerts:**
  - tick lag above 30 s for 2 minutes;
  - a live match with no event for 3 game minutes;
  - a match still live 3 hours after kickoff;
  - any `failed` match (the existing SQL alert, #1112).
- **Amended 2026-12-19:** a silent match is one with no event for **20 minutes of wall
  time**, not 3 game minutes: the game clock stands still through breaks, so it cannot
  tell half-time (15 minutes) from a stuck match. A match is stuck live **5 hours** after
  kickoff, not 3: a match due during an outage tips off up to 3 hours late, then lasts
  about 1h30.

### Rollout

1. **Expand migration.** Adds `live`, plus `period`, `clock_seconds` and `inserted_at` as
   nullable columns with the CHECK. The running release ignores them. The backend reads
   the stored clock when it is there, the derived one otherwise.
2. **Engine on staging.** Wipe, regenerate the season, then live over at least two
   weekends. Measured: regeneration time, WAL, tick lag, CPU and memory.
3. **Production regeneration on a weekday,** with no match due. A migration empties the
   generated data, as `20261107120000_wipe_generated_data` did. Season setup rebuilds the
   season on the new schedule, and the engine reconstructs the past (~105M events) in
   batches. The site shows partial data until it finishes.
   **Amended 2026-12-20:** steps 2 and 3 ran the same day, a Sunday. Staging had played live
   since the day before, not over two weekends; its regeneration was the rehearsal: 14,514
   past matches in 11 minutes, 1.43 GB of WAL, 0 failed. Production's migration ran at 17:51
   UTC, with no match due within 3 hours. Season setup took 5 minutes and the replay of
   328,392 past matches 4 h 15 (~1,300 a minute), 0 failed. Node CPU stayed at 50–67%.
4. **Rollback before step 5** is the previous image. The old scheduler still works on the
   expanded schema: `generating` is allowed and the new columns are nullable.
5. **Contract migration** once production has run live for a weekend. Drops `generating`;
   `period`, `clock_seconds` and `inserted_at` become `NOT NULL` (the regeneration leaves no
   older row); the backend's derived clock is deleted. From here, rollback is a fix forward.
   **Amended 2026-12-22:** the batch scheduler goes in the same release. `inserted_at` gets no
   default, since the engine writes it, and `match_events_clock_paired` is dropped: two
   `NOT NULL` columns say more than it did.

## Alternatives considered

- **Precompute the season, or simulate at kickoff, and reveal by time.** Rejected: the
  result exists before the match is played, and Predict would close after the outcome is
  known.
- **Commit per period (D1 option 2).** Rejected: commits paced by nothing, and four
  updates per match are not a play-by-play.
- **Replay from a stored seed for recovery.** Rejected: a stored seed is a precomputed
  match.
- **Snapshot the engine state every tick.** Rejected on cost (above), for a gain the event
  log already gives.
- **Fast-forward after downtime.** Writes events that nobody saw live as if the match had
  gone on; pausing is what a real match does when play stops.
- **One process per match, or async tasks.** Thousands of sleepers for work that one loop
  does in milliseconds; harder to stop, lock and observe.
- **A per-match transaction every tick.** ~800 commits per second at a slot's peak, each
  an fsync, for an isolation the per-match retry already gives.
- **SSE first, as the roadmap had it.** A stream over a 10-second poll, with a connection
  per viewer on one node, no fresher than polling the same query.
- **Rewrite in TypeScript, sharing Prisma and `common/constants`.** Gains the shared
  constants, loses the simulator's calibration, and the stored clock removes the main
  duplicate anyway.
- **Keep the past and switch over mid-season.** Rejected by the maintainer: one engine
  for all data.

## Consequences

- The writes spread out. A slot of ~4,000 matches becomes ~4,000 × 348 events over about
  1h40: roughly 230 rows and 80 KB of WAL per second at peak, against bursts of minutes
  today. The total WAL and storage per season do not change.
- **`inserted_at` costs about 1.4 GB a season.** It is the proof that nothing was computed
  ahead.
- **The regeneration writes ~105M rows at once:** ~35 GB of WAL by the measured rate of
  ~330 B per row. It goes to R2 and stays there for the 14 days of retention. It is timed
  on staging before production.
  **Measured 2026-12-20:** 114.8M events and 44.9 GB of WAL, ~390 B per row. `pg_wal` stayed
  at ~1.06 GB and archiving had no new failure.
- **The node holds one season, not two.** At ~19 GB a season, a second season pushes the
  disk past 90%. Wave 5 (past seasons) needs a storage decision first: a Hetzner volume,
  older events archived to R2, or older events dropped while their box scores are kept.
  **Measured 2026-12-20:** the database is 15 GB with 328,392 of the season's 518,856
  matches played. In proportion, a full season would be ~24 GB, not 19.
- **Autovacuum bursts stay.** The 122-segment burst on 12 Dec at 13:00 UTC was the
  insert-triggered autovacuum of `match_events` (13:03:56), whose full-page images are not
  compressed (`wal_compression` is off). The engine spreads the inserts, not the vacuum.
  Turning on `wal_compression` is its own change, measured, with the ~1-minute restart it
  costs.
- **`docs/boundary.md` §1** is rewritten when the stored clock ships, and deleted when
  the derived clock goes, not before.
- **Simulator calibration.** Stoppages, timeouts and the live coach change it, under the
  criterion above. The season sample report is rewritten in those pull requests.
- **Interview demos on a weekday run on staging.** A staging-only command creates
  exhibition fixtures that start a minute later. The real engine plays them, and they are
  labelled as exhibitions, outside standings. Staging is behind Cloudflare Access, so the
  demo is shown by screen share.
  **Amended 2026-12-19:** the command brings a pool's next matchday forward to now
  instead. An exhibition needs a fourth championship level, which some 45 frontend files
  read; the season's own matches, played a few days early on staging, need no schema
  change, and the pool keeps its order of matchdays.
