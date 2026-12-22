# Cross-boundary assumptions

> What the scheduler, the backend and the frontend assume about each other beyond what any check enforces — and what to look at when a change touches one of them.

---

## Why this list exists

The three parts of the system are separate programs. The backend and the scheduler never import each other, and the frontend talks to the backend only over HTTP. Most changes stay inside one of them and can be reviewed there.

One coupling is mechanically checked: **the response shapes.** Backend DTOs produce `docs/openapi.json`, the frontend generates `shared/types/api.generated.ts` from it, and the `contracts` CI job fails when either is stale. A renamed or retyped field breaks the frontend typecheck. See [`api.md`](./api.md).

Everything below is a coupling that **no type and no check fully carries**; each section says which part of it a test covers. A change on one side compiles, passes its own tests, and breaks the other side silently. When a change touches anything in this list, review the other side too.

---

## 1. The game clock

The scheduler stores each event's game clock: `period` (1–4, then 5, 6, … for overtime) and `clock_seconds`, the whole seconds left in it (`LiveMatch._add_event` in `apps/scheduler/simulation/match_simulator.py`). The API sends them as `period` and `secondsLeft`, and adds `gameSeconds`, the game time from tip-off, which `gameSecondsOf` in `apps/backend/modules/matches/match-period.ts` computes from the two. The frontend reads game time only from those fields, never from `occurredAt`: it shows `secondsLeft` as the clock, places plays on the match-events chart at their `gameSeconds`, puts each period's buzzer at an event's `gameSeconds` plus its `secondsLeft` (`periodEnds` in `apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/matchFlow.ts`), and groups a foul with its free throws by game second.

`occurredAt` is the wall-clock instant. The simulator stops the game clock on whistles, free throws, late baskets and between periods (`data-pipeline.md`, *Wall clock*), so `occurredAt` runs ahead of game time, and nothing may read game time from it. Events written before the clock was stored have no `period` or `clock_seconds`; for them the backend still derives both from `occurredAt` in `matchClock`, which is right for them because they were written without stoppages.

The period lengths are mirrored, not shared: `QUARTER_LENGTH` and `OVERTIME_LENGTH` in the simulator, and `QUARTER_SECONDS` and `OVERTIME_SECONDS` in `match-period.ts`, which `gameSecondsOf` and `matchClock` use. `match-period.spec.ts` reads the simulator's constants from its source and fails when the two differ. Each side also has its own tests: `apps/scheduler/tests/test_quarters.py` asserts the buzzers, `match-period.spec.ts` the period boundaries and the clock at them.

**Breaks when:** a reader computes game time from `occurredAt`. A period length changed in the simulator alone would make the backend's `gameSeconds` wrong for every event, and fails `match-period.spec.ts`.

---

## 2. The response envelope

`TransformInterceptor` (`apps/backend/common/interceptors/transform.interceptor.ts`) wraps every successful response in `{ data }`, and paginated results nest `items` inside `data`. The frontend unwraps `data` in one place — `request` in `apps/frontend/shared/api/request.ts`, which every request from the server or the browser goes through — and the generated types describe the unwrapped payload.

**Breaks when:** the envelope changes shape. Every fetch fails at runtime with no type error.

## 3. Vocabularies mirrored by hand

Event types, roles, positions, genders, categories and competition levels each exist in up to four places:

| place | file |
| --- | --- |
| database | CHECK constraints in `apps/backend/prisma/migrations/` — the source of truth: event types, genders and levels in `0_init`, categories and positions in `20261016120000_check_category_and_position`; roles have none |
| backend | `apps/backend/common/constants/` |
| frontend | `apps/frontend/shared/constants/` (the kebab-case files) |
| scheduler | `apps/scheduler/event_rules.py` and `simulation/tuning.py` |

The generated API types carry the backend's values as string unions, and the frontend constants are typed against them (`satisfies Record<string, EventType>` and the like): a frontend value the API does not have fails the typecheck. The other direction is checked for event types only: `eventConfig.ts` is keyed by every `EventType`, so an event type the backend adds fails the frontend's typecheck until it has an icon, a label and a category. The competition time zone follows the same posture (§4).

**Breaks when:** a value is added or renamed in the database or the scheduler alone, or in the backend alone for anything but event types. An event type the frontend does not know, from a backend deployed ahead of it, still renders with a generic icon, in the "other" category.

## 4. The competition time zone

Every match instant is stored in UTC. Its wall-clock meaning is defined in one zone — `Europe/Paris` — because the competition is French: a date filter of `2026-02-05` means the French calendar day, not the server's, which is UTC in the container and whatever a laptop is set to in development.

Every image sets `TZ=UTC` in each of its final stages, since each starts from a fresh base image: date logic must give the same answer whatever zone the host is in.

That identifier is named once per language, and the three are **deliberately not shared**:

| language | constant | file |
| --- | --- | --- |
| backend (TS) | `COMPETITION_TIME_ZONE` | `apps/backend/common/constants/competition-time-zone.ts` |
| frontend (TS) | `COMPETITION_TIME_ZONE` | `apps/frontend/shared/utils/matchDate.ts` |
| scheduler (Python) | `PARIS` | `apps/scheduler/utils/schedule_utils.py` |

No cross-language mechanism exists in this repo and none was invented for one string. An environment variable would turn a compile-time constant into a runtime input, so a typo becomes a production bug instead of a build failure; a code generator is new build machinery for a value that has never changed. It is the posture §3 takes for the enum lists.

The cost this accepts is that a change means editing three files. It is written down here so the duplication is not mistaken for an oversight and "fixed" into a shared runtime input.

One deliberate exception: `matches.service.spec.ts` imports neither the backend constant nor the zone name — it writes its expected instants out as literal UTC timestamps. The spec is the oracle for that constant: importing it, or recomputing the expected instants from the zone, would compare the implementation with itself.

**Breaks when:** one of the three changes alone. The scheduler, the backend's date filters and the frontend's dates then disagree on which calendar day a match belongs to.

## 5. Freshness is decided in three places

How stale a page can be is the combination of:

| layer | setting | file |
| --- | --- | --- |
| backend | `CACHE_TTL`, applied by the cache interceptor | `apps/backend/common/constants/cache-ttls.ts` |
| frontend server | `ServerRevalidate` on `request` | `apps/frontend/shared/api/request.ts` |
| frontend client | `staleTime` / `gcTime` per query | the table in [`frontend.md`](./frontend.md) |

**Breaks when:** one layer changes alone. A shorter client `staleTime` does nothing if the backend serves a cached response for longer.

## 6. What the simulator says is shown as fact

The match card and the timeline present the scheduler's output as basketball: `overtime`, `forfeit`, the event roles (who shot, who assisted, who fouled), and the absence of draws (enforced by the `no_draws_allowed` constraint on `matches`). The frontend checks none of it.

**Breaks when:** the simulator changes what a field means. Run the season sample (see `CLAUDE.md`) before and after, and look at a match page — the aggregate numbers alone do not show a label that now lies.

## 7. What a DTO contains

Which fields a response carries, and which derivations happen on the backend rather than in a component, is a joint decision. Unused fields and frontend-side recomputation are both invisible from one side: the backend sees a valid response, the frontend sees data it can use.

**Look for:** a frontend function that combines several fields of one response into a new value, and a DTO field no component reads.

---

## Checklist for a change

1. Does it change how the simulator writes time, periods, or any event field? → §1, §6
2. Does it change the interceptor, the error filter, or pagination? → §2
3. Does it add or rename an enum value anywhere? → §3
4. Does it change how a date is scheduled, filtered or shown? → §4
5. Does it change a cache lifetime on any layer? → §5
6. Does it add a field to a DTO, or a derivation to a frontend component? → §7
