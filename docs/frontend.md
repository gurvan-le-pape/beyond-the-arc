# Frontend

> Key decisions made in the Next.js frontend: routing and rendering strategy, data fetching architecture, internationalisation, design system, map integration, shot chart, and error handling.

---

## Overview

The frontend is a Next.js 16 application using the App Router. It is not a pure server-rendered app nor a pure SPA — it uses a deliberate split: server components and SSR for the initial page load, TanStack Query for client-side data that needs to stay fresh or respond to user interaction. The rest of this document covers each area where a non-obvious decision was made.

How feature code is organized on disk — component folder structure, hooks/types placement, naming, imports — is defined and lint-enforced separately in [frontend-conventions.md](./frontend-conventions.md).

---

## Routing and rendering

### Route structure

Two route groups under `app/[locale]/` split the app by the shell it needs. Groups add no URL segment, so the split is invisible in the URLs:

- **`(chrome)/`** — everything with the standard shell. Its layout renders the header, footer and page background; a page contributes only its `<main>`, through `PageLayout`. Inside it, `(public)/` groups the basketball data pages (championships, the day's matches at `live`, matches, players, teams, organisations, search); the informational pages (`about`, `architecture`, `docs`, `product`) and the home page sit beside it. `(public)/` holds no layout or `error.tsx` of its own: every page in the group shares `(chrome)/error.tsx`.
- **`(fullscreen)/`** — the clubs map, and only the map. Header, no footer, pinned to the viewport height so the map fills what is left. It is a map application rather than a document, and a footer under it would either be unreachable or shrink the map.

**The chrome is a layout, not part of `PageLayout`, because Next renders `error.tsx` and `not-found.tsx` _instead of_ the page.** As a layout, the header and footer stay on screen on an error card, a 404 and a `loading.tsx`, and no boundary has to rebuild them. The home page still uses `PageLayout`'s `edgeToEdge` variant for its bento sections.

The boundary between server and client is drawn around interactivity, not data. If a component renders once and never changes in response to user input, it is a server component. If it needs to filter, paginate, or update reactively, it becomes a client component backed by a TanStack Query hook.

### Rendering strategies

**The route decides when a page renders. The fetch decides how long its data lives.** Build time renders markup, never data: the frontend image is built with no backend reachable, so nothing that fetches can be prerendered. Each page falls into one of four cases, set by its route directives:

- **No directives**: the page fetches nothing server-side, so it prerenders as a static shell. Its data arrives client-side through TanStack Query. Used by: championships list, clubs list, search, product, architecture, docs.
- **`dynamic = "force-dynamic"`**: the page fetches server-side, so it must stay out of the prerender pass. Rendering per request is cheap: the backend call underneath is served from the Data Cache (see [Cache timing policy](#cache-timing-policy)), so a render is a cache read rather than a query. Used by: home, about and organizations landing (platform counts), map, committees list, leagues list.
- **No directive, rendered per request anyway**: championship detail reads `?pool=`, a request-time API that already keeps the route out of the prerender pass, so it carries no `force-dynamic`.
- **`generateStaticParams` returning `[]` + `dynamicParams = true` + `revalidate`**: dynamic routes with far too many IDs to enumerate. Nothing is pre-built; each page is generated on first request and the rendered HTML is cached for the window. Used by the six detail pages: **club, committee and league at 1 hour; match and player at 60 seconds, team at 5 seconds**, because match and player fetch at least one `ServerRevalidate.LIVE` endpoint and team a `ServerRevalidate.SCORES` one (its match history) and **the lowest `revalidate` anywhere in a route sets the frequency for the whole route**. A segment `revalidate` is a default, not a ceiling: it "does not override the `revalidate` value set by individual `fetch` requests".

**The empty array is required.** `generateStaticParams` returning `[]` is what opts a route into ISR without pre-building anything. Upstream: _"You must always return an array from `generateStaticParams`, even if it's empty. Otherwise, the route will be dynamically rendered."_ Without the export, `dynamicParams` and `revalidate` are dead config and every request runs a full server render. The six routes are listed in `.next/prerender-manifest.json` → `dynamicRoutes`, which is the only place this is observable.

**`revalidate` and `force-dynamic` are not complementary: never pair them.** `force-dynamic` opts the route out of the Full Route Cache, which is what `revalidate` writes to, so a `revalidate` beside it is inert. Caching belongs on the fetch, `request`'s `revalidate` option, where it applies however the route renders.

### How data reaches components

A server-rendered page fetches at the top of its function, through the feature's service module, with independent fetches in one `Promise.all`, and passes the results down as props. The child components are presentational and take no loading or error state, because the data is already resolved. The player page is the typical shape:

```
const [player, matchHistory, shots] = await Promise.all([
  playersService.getById(playerId),
  playersService.getMatches(playerId),
  matchesService.getShotsByPlayerId(playerId),
]).catch(handleServerError);
```

The season shot chart (`SeasonShotChart`) receives its points this way: the page passes `shots` straight through, since the API's shots already carry `made`.

There is no `HydrationBoundary` prefetching in the app: server-owned data reaches components as props, not through a dehydrated cache.

**Client islands keep the client boundary small.** Where a server page needs one interactive control, the control is a small client component passed into a server component's slot. Championship detail (`championships/[championshipId]/page.tsx`) is the example. The selected pool lives in `?pool=`. `ChampionshipPoolSelect` only calls `router.replace`, and the page passes it to `ChampionshipHeader` through its `poolSelect` prop. Changing the URL re-renders the page on the server, which fetches the selected pool's standings (`standingsService.getByPoolId`) and matches and passes them to `StandingsTable` and `MatchesByRound` as props. Because the URL holds the state, the islands need no common client parent. Marking the parent `"use client"` instead would pull the table, header and breadcrumb into the bundle to be hydrated for nothing.

**Pages that are interactive from the first render are client pages.** They use TanStack Query hooks for data, local state for filters, and `useSearchParams` for URL-synced tabs: the clubs list (debounced search, cascading league/committee selects, pagination), the championships list and the search page.

### URL-driven tab state

Tabs whose state should survive navigation or be shareable via URL use a `QueryTabs` component that reads the active tab from the `tab` search param via `useSearchParams()`, with a fallback to a default if the param is absent or invalid. Used on: championships list, search page.

---

## Data fetching architecture

### One service module per feature

Every feature has one service module, `x.service.ts`, that declares each backend endpoint it uses once. Every method goes through `request` in `shared/api/request.ts`, a GET over native `fetch` that runs unchanged on the server and in the browser:

```typescript
getById(id: number, signal?: AbortSignal): Promise<Player> {
  return request(`/players/${id}`, { revalidate, signal });
}
```

A server component calls the method bare; a query function passes TanStack's `signal`, which is what lets query-core abort a superseded request. Both import the same `playersService` from `@/features/players/api`, so moving a call site between server and client fetching changes the call site and nothing else.

`request` handles what differs between the two runtimes:

- **Base URL.** On the server it is `INTERNAL_API_URL`, `http://backend:4000/api` in production (`infra/k8s/app/base/frontend.yaml`) and under Compose — `backend` is the name of the Kubernetes Service and of the Compose one — so SSR requests reach the backend over the internal network without going through the ingress or the public domain. In the browser it is `NEXT_PUBLIC_API_URL`, the relative `/api`: the page's own host, whose proxy routes it to the backend, so the same build works on any host. `INTERNAL_API_URL` is not `NEXT_PUBLIC_`, so it never reaches the browser bundle.
- **Caching.** The `revalidate` option sets how long the response lives in Next's Data Cache, defaulting to one hour — see [Cache timing policy](#cache-timing-policy). The browser ignores it; there, freshness is the query's `staleTime`.
- **Failures.** A non-2xx response throws an `ApiError` built by `toApiError` from the response's status, the backend's error envelope and its `x-request-id`. In the browser, a request that got no response at all throws an `ApiError` with `statusCode: 0`. On the server such a failure is rethrown untouched, because Next signals its own render control flow by throwing out of `fetch`.

It also unwraps the standard response envelope (`{ data: ... }`), so services return typed data rather than extracting `.data` at every call site, and serialises `params` to a query string, leaving out `undefined` and `null` values. Every request carries a 30-second timeout, since native `fetch` has none.

**Caching belongs on the fetch.** A `revalidate` exported from a page caches rendered HTML, cannot apply to a `force-dynamic` route, and does nothing at all unless the fetch underneath is cacheable; since Next 15 a fetch that passes neither `cache` nor `next.revalidate` is `no-store`, so an uncached fetch means one backend query per request per page regardless of what the page declares.

### Query Options pattern

Client-side data fetching is organised around the **Query Options pattern**, implemented in four files per feature. Using players as an example:

**`playersKeys.ts`** — a key factory that produces typed, hierarchical cache keys:

```typescript
export const playersKeys = {
  all: ["players"] as const,
  lists: () => [...playersKeys.all, "list"] as const,
  list: (filters?: PlayerFilters) => [...playersKeys.lists(), filters] as const,
  details: () => [...playersKeys.all, "detail"] as const,
  detail: (id: number) => [...playersKeys.details(), id] as const,
};
```

The hierarchy matters: invalidating `playersKeys.all` cascades to every players-related query. Invalidating `playersKeys.details()` only clears detail queries, leaving list queries intact.

**`playersQueries.ts`** — a query options factory that co-locates the query key, query function, and cache configuration in one place:

```typescript
export const playersQueries = {
  detail: (id: number) => ({
    queryKey: playersKeys.detail(id),
    queryFn: ({ signal }: QueryFunctionContext) =>
      playersService.getById(id, signal),
    ...CACHE_TIERS.playerStats,
  }),
};
```

This is the single source of truth for each query. `useQuery`, `prefetchQuery`, and any future `useSuspenseQuery` calls all spread the same options object — there is no risk of key or config drift between call sites.

**`usePlayers.ts`** — thin hooks that spread query options and expose a clean API to components:

```typescript
export function usePlayer(id: number) {
  return useQuery<PlayerDetail, ApiError>(playersQueries.detail(id));
}
```

Components import hooks, never query options or services directly.

**Prefetch utilities** — a feature's queries file can also export an `xPrefetch` object of functions that warm the cache from a hover or focus handler, before the user asks for the data:

```typescript
export const xPrefetch = {
  detail: (queryClient: QueryClient) => (id: number) => {
    queryClient.prefetchQuery(xQueries.detail(id)).catch(() => {});
  },
};
```

No feature has one today.

**Hooks and prefetchers exist where a client component calls them.** A detail page fetches on the server by calling the service method bare, so it needs no `useX(id)` hook, and a feature carries no prefetcher until a handler wants one. Adding either later is a few lines over a service method that is already there.

### Cache timing policy

Cache lifetimes are set per query based on how often the data realistically
changes. Every tier the client sets is listed here — a new query picks one of
these rows rather than a fresh number, and adding a row is the way to introduce
a genuinely new answer to "how often does this change?":

| Data                                                               | Tier          | `staleTime` | `gcTime` | Rationale                                                                                                           |
| ------------------------------------------------------------------ | ------------- | ----------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| Anything that sets neither (`QueryClient` default)                 | —             | 1 min       | 5 min    | A floor, not a policy — every tier below states its own                                                             |
| One match, on its page                                             | `live`        | 0           | 1 min    | Asked for again every 5 s while the match is being played, and refetched on mount over the server copy, which can be 60 s old |
| Name-search results (clubs, teams, players)                        | `nameSearch`  | 1 min       | 2 min    | A result set is consulted once and rarely returned to                                                               |
| Matches — list                                                     | `matches`     | 5 s         | 5 min    | A live match's score so far moves every 5 s; asked for again on mount past that. The day page (`/live`) asks again every 5 s while it shows a live match |
| One player's detail, with their season stats                       | `playerStats` | 2 min       | 10 min   | Changes with every match the player plays, kept as long as other player data                                        |
| Entity metadata — championships, players, teams, clubs, committees | `entity`      | 5 min       | 10 min   | Changes rarely within a session                                                                                     |
| Leagues                                                            | `leagues`     | 5 min       | 15 min   | Reference data, loaded early and reused across features                                                             |
| The full club list (`/clubs/all`)                                  | `clubList`    | 24 h        | 10 min   | Only a static-data refresh moves it, and the server half caches it for the same 24 h (`ServerRevalidate.REFERENCE`) |
| GeoJSON boundaries                                                 | `geometry`    | ∞           | ∞        | Static assets — French administrative boundaries do not change                                                      |

Each tier is an entry of `CACHE_TIERS` (`shared/constants/cacheTiers.ts`).
A `features/*/api/*Queries.ts` options factory spreads one tier into each
query, and the hooks never set a lifetime of their own.

The `gcTime` column applies in the browser only. During a server render the
`QueryProvider` builds a client that pins every query's `gcTime` to `Infinity`,
TanStack's server default. A finite value there arms a timer that keeps the
whole render in memory until it fires; see `ServerQueryClient` in
`shared/providers/QueryProvider.tsx`.

**Background refetching on window focus is off** — `refetchOnWindowFocus: false`
on the `QueryClient`, and no query overrides it. `refetchOnMount` is `true`, so a
stale query refetches when a component mounts and not before. Beside that, two
queries poll, every 5 s (`LIVE_POLL_MS` in `matchesQueries.ts`) and only while
what they show is being played: one match on its page, and the day page's
championships while any of their matches is live. The map asks which clubs are playing
(`/clubs/live`) every 30 s while it is open (`LIVE_CLUBS_POLL_MS` in
`clubsQueries.ts`): that set changes only at tip-off and the final whistle.

On the server, the same question is answered by the Data Cache, with tiers
declared as `ServerRevalidate` in `shared/api/request.ts` and passed through
`request`'s `revalidate` option. Each service module sets the tier per
endpoint:

| Tier        | Window | Endpoints                                                                                  |
| ----------- | ------ | ------------------------------------------------------------------------------------------ |
| `REFERENCE` | 24 h   | `/clubs*`, `/committees*`, `/leagues*`                                                     |
| `DEFAULT`   | 1 h    | `/players`, `/players/:id`, `/teams`, `/championships*`, `/stats`                          |
| `LIVE`      | 60 s   | `/matches/:id*`, `/pools/:id/standings`, `/pools/recent`, `*/shots`, `/teams/:id` |
| `SCORES`    | 5 s    | `/matches`, `/pools/:id/matches`, `/teams/:id/matches`, `/pools/:id/standings/live`, `/clubs/:id/standings` — a live match's score so far, which moves every 5 s |

`DEFAULT` applies to any call that does not ask for something else, so a new
endpoint is cached whether or not its author thought about it.

#### Where the server cache lives

In memory only. `experimental.isrFlushToDisk: false` in `next.config.js` stops
Next writing the Data Cache (`.next/cache/fetch-cache/`) and ISR renders
(`.next/server/app/`) to disk, which leaves the in-process LRU as the single
store, capped by `cacheMaxMemorySize` (50 MB by default).

With disk writes on, nothing ever deleted those files. A player detail page
costs about 340 KB per locale (three fetch entries, plus HTML, RSC payload and
metadata), and there are hundreds of thousands of player pages. Recreating the
container on every deploy was the only thing that cleared them, and five weeks
without a deploy filled the production disk (2026-09-27, 27.4 GB in the
frontend container alone).

The trade-off: the cache is empty after a restart, and an entry evicted by
size is re-rendered on its next request. Neither is new: every deploy already
started from an empty cache, and a long-tail page such as one player out of
hundreds of thousands is rarely requested twice within its revalidate window
anyway. Build-time prerendered pages are unaffected, since they are read from
the image rather than from the cache.

Next 16 also remembers the lifetime of every ISR page it has served, in a map
that neither `cacheMaxMemorySize` nor anything else bounds
([vercel/next.js#99335](https://github.com/vercel/next.js/issues/99335)).
Crawlers rarely open the same address twice, so it grew until the server ran out
of memory (2026-12-25, after 66 hours and about a million requests).
`instrumentation.ts` keeps that map empty: a cached page carries its own
lifetime, which is the one Next uses. Remove it once the installed Next bounds
the map; before that, a Next upgrade checks that the map still stays empty.

---

## Internationalisation

Internationalisation is handled by **next-intl**. The `[locale]` dynamic segment at the top of the route tree drives locale detection and message loading. All user-facing strings are accessed via the `useTranslations` hook in client components and `getTranslations` in server components — no raw strings appear in component JSX.

The locale segment is present in every URL but is invisible in terms of layout: the `(chrome)` route group wraps the pages under a shared layout without adding a URL segment of its own.

### Never pass the translator as a prop

A component either resolves its own strings or receives finished `string`s. The `t` function itself never crosses a component boundary — no `t={t}` props, no `readonly t: ReturnType<typeof useTranslations>` in a props interface. This half is enforced by the `no-translator-prop` ESLint rule, which flags both the type and the pass site (the latter resolved through scope, so a renamed `translate={t}` is caught too).

This is a hard rule rather than a stylistic one, for three reasons:

- **It cannot survive a client boundary.** React refuses to serialise functions from a server component into a client component, so the day a translator-taking component gains `"use client"`, the call site throws at runtime. A component that resolves its own strings is free to move between environments; one that takes `t` is silently pinned to its caller's.
- **It hides the namespace.** `<Foo t={t} />` gives no indication which namespace `Foo`'s keys are read from — that lives at the call site, arbitrarily far away. `getTranslations("organizations")` inside the component states it where the keys are used.
- **The two translators are near-identical types.** `useTranslations` (client) and `getTranslations` (server) are structurally similar enough that annotating a prop with one and passing the other type-checks cleanly. The organizations landing page did exactly this and TypeScript never complained.

### Who resolves which string

The choice between self-resolving and receiving strings is decided by **who owns the string**, not by which layer the component sits in — `shared/` contains both kinds.

- **The component's own vocabulary** — chrome that reads the same wherever the component is used — is resolved by the component. `shared/components/navigation/Pagination.tsx` resolves its own `filters` keys (`pagination.nextPage`, `pagination.resultsPerPage`); those strings are Pagination's, not its caller's.
- **The caller's content** is passed in as plain `string`s. `shared/components/layout/PageHero.tsx` takes `title` and `lead` as strings because each page draws them from its own namespace; the component cannot know which.

`shared/components/navigation/Breadcrumb.tsx` shows both in one file, correctly: it resolves `tCommon("breadcrumbAriaLabel")` for its own landmark label while accepting each `items[].label` as a caller-supplied string.

These two mechanics are one rule applied to two kinds of string, not two competing styles to choose between, and neither collapses into the other:

- **Caller content is often not a message at all.** Detail-page breadcrumbs pass `{ label: club.name }` and `{ label: committee.name }` — values straight from the API, with no key in any namespace. A component that insisted on resolving its own content could not render them.
- **Component chrome does not survive being lifted out.** `Pagination` owns seven strings, one of which interpolates four values. Hoisting those to its callers would mean seven props per call site and a caller that has to know Pagination's interpolation shape, and adding a string would touch every page that paginates.

So the question to ask about a string is never "which pattern does this component use" but "whose string is this" — and the answer is usually obvious.

Feature components are usually the first kind — they are tied to one namespace by construction — so they resolve their own strings and take only domain props. `features/players/components/detail/PlayerHeader.tsx` and `features/teams/components/detail/TeamHeader.tsx` are the server-side pattern (`async` + `await getTranslations(...)`, domain props only); `features/competitions/championships/components/detail/ChampionshipPoolSelect.tsx` is the client-side equivalent.

Pages resolve translations for their own JSX and for anything they pass down as content — breadcrumb `items`, `PageHero` copy, config arrays mapped to string props. In a page, `t` is the page's own namespace, in `generateMetadata` as in the body, and any other is named after it (`tCommon`, `tOrganizations`); several load in one `Promise.all`, own namespace first. A page calling `setRequestLocale(locale)` is what lets its server children use the request-scoped short form `await getTranslations("namespace")` instead of the `{ locale, namespace }` object form.

### Capitalisation

French copy is in sentence case, headings and buttons included: "Historique des matchs", "Voir le produit". Only the first word and proper nouns take a capital, and `&` is written "et". English copy may use title case for headings; the two catalogues are not copies of each other's casing.

A label followed by a colon goes through `common.withColon` (`t("withColon", { label })`) rather than a `:` written after it in JSX or inside the label itself: French puts a non-breaking space before the colon, English does not. The label stays colon-free, so it also works as an `aria-label`.

### Numbers

Every number on screen goes through next-intl's formatter, so the locale picks the decimal separator, the grouping and where a percent sign sits: `12.5` and `46%` in English, `12,5` and `46 %` in French.

- **Counts and signed values**: `useFormatter().number(…)` in a component, `(await getFormatter()).number(…)` in an async server component. `StandingsTable` passes `{ signDisplay: "exceptZero" }` for the point difference.
- **Per-game averages and percentages**: `createStatFormat(useFormatter())` from `@/shared/utils/statFormat` (`await getFormatter()` in an async server component). `perGame` always shows one decimal; `percent` takes the API's 0–100 value, not a 0–1 fraction. It takes the formatter instead of being a hook, so that an async server component, which cannot call one, uses the same function.
- **Inside a message**: pass the formatted string as the argument, and leave the unit out of the catalogue. `chartSummary` takes `{percent}` already formatted, because a `%` written into each locale's string puts the spacing in the wrong hands.

`toFixed`, `toLocaleString` and `new Intl.NumberFormat` are banned under `app/`, `features/` and `shared/` by `no-restricted-syntax` in `eslint.config.mjs`: the first ignores the locale, and the other two bypass the one the request already resolved. Percentages used as CSS positions (`left: ${x}%`) are layout, not text, and are unaffected.

---

## Design system

### Colour: roles and neutrals

Components never name a colour. They name a **role** — what the colour is for — and the role resolves per theme. There are two layers, each in its own file:

| Layer                   | File                           | What it holds                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roles                   | `styles/roles.css` (generated) | For every **tone** of `styles/tones.json` — brand (`primary`, `secondary`), status (`success`, `error`, `warning`, `info`), gender (`male`, `female`), level (`national`, `regional`, `departmental`), entities (`clubs`, `players`, `teams`, `matches`, `category`, `division`, `pool`, `position-g/f/c`) and sides (`home`, `away`) — seven roles per theme. |
| Neutrals and fixed sets | `styles/globals.css`           | Surfaces, `divide`, the text scale, the shot-chart court, and the match-event label colours.                                                                                                                                                                                                                                                                   |

**The roles come in pairs, and a pair is what a component uses:**

| Role                                    | Tailwind                                                        | For                                                                           |
| --------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `solid` / `solid-hover` with `on-solid` | `bg-solid-error hover:bg-solid-error-hover text-on-solid-error` | A filled control or panel, and the text on it                                 |
| `tint` / `tint-hover` with `ink`        | `bg-tint-clubs text-ink-clubs`                                  | A low-emphasis fill — a badge, a chip, a selected option — and the text on it |
| `ink`                                   | `text-ink-primary`                                              | Text or an icon in the tone, on any surface (links included)                  |
| `line`                                  | `border-line-regional`                                          | A border in the tone                                                          |

**The steps are solved, not picked.** Radix tunes its scales for APCA rather than WCAG 2, so a fixed step per role does not hold 4.5:1 — white on blue step 9 is 3.3:1, on amber step 9 1.6:1. `apps/frontend/scripts/generate-palette.mts` (`npm run palette`) therefore chooses each tone's steps per theme by one rule: `solid` is the first step from 9 up that carries white at 4.5:1 with a hover step beside it that does too, else the same search with dark ink; `ink` is the lightest OKLab mix of steps 11 and 12 that clears 4.5:1 on the three surfaces and on the tone's tint (step 12 alone is near-black and drops the hue). In light, that makes most fills a step 11 with white text; in dark, the vivid scales keep step 9 and take dark text. The high-contrast theme runs the same rule at **7:1**, and a tone may name another scale for that theme alone — the brand is yellow there, the secondary cyan. Regenerate after changing `tones.json`, a surface colour, or the Radix version; the output is Prettier-clean, so a regeneration diff is a real change.

**`styles/contrast.spec.ts` checks every promise, and it blocks CI.** It reads the custom properties of `globals.css` and `roles.css` in all three themes and fails on any of: the text scale from `secondary` up on each surface; each event label colour on each surface; every tone's `on-solid` on its `solid` and `solid-hover`, and its `ink` on each surface and on its `tint` and `tint-hover` (7:1 for the roles in high contrast); the court's lines and figures on its floor (4.5:1) and the made/missed marks on it (3:1, WCAG's floor for meaningful graphics). There is no list of tolerated failures.

So the rules for a component are short. **Pair the role with its partner**: `on-solid` on `solid`, `ink` on a surface or on `tint` — never white on a fill, never `ink` on a `solid`. **Do not lower a role's opacity under text** (`text-ink-warning/60` is no longer `ink`). Opacity on a fill is fine where the text sits on a surface the test covers. And a tone carries meaning — a feature that wants colour for decoration takes the brand, not a status or a level whose hue would read as a statement.

**Neutrals:**

- `surface.base` / `surface.subtle` / `surface.raised` — layered backgrounds; see the surface context system below.
- `divide` — the single border and divider colour.
- `text.*` — `muted` → `secondary` → `body` → `emphasis` → `heading`. **`secondary` is the lightest step that may carry text a reader is meant to read**; `muted` is for decorative icons, separators and disabled controls, and cannot be darkened to AA without collapsing into `secondary`.
- `court.floor` / `court.line` / `court.label` — the shot chart; see [Shot chart](#shot-chart).
- `event.*` — one label colour per match-event category, solved per theme to clear 4.5:1 on every surface while staying at least 23 CIE76 dE apart; see `features/matches/constants/eventColors.ts`.
- `backdrop` — the scrim behind a modal, a bottom sheet or the map's drawer: black at 50%. The one colour that is the same in every theme, so it is a plain value, not a custom property.

**Structural tokens:**

- Corner radius uses Tailwind's own scale, with no custom keys: `rounded-xl` (12px) for cards, panels and tables, `rounded-lg` (8px) for buttons and other controls, `rounded-md` (6px) for inputs and menu items
- `fontSize.2xs` — 11px, one step below `xs`, for dense labels (chart legends and axes, overline badges). It sets the size only, so the line height comes from the surrounding text; Tailwind's own `xs`–`3xl` cover the rest.
- `boxShadow.card` / `boxShadow.card-hover` — elevation shadows
- `zIndex` — named layers in order: `raised` (lifted inside its own component), `dropdown` (a menu anchored to a control), `header`, `backdrop` and `drawer` (a side panel and its scrim), `modal`, `tooltip` (a hover readout, which can sit over a modal), `skip` (the skip link). An element takes the layer of its job; a raw `z-50` has nothing saying what it outranks.

**There are three themes, not two, and no component knows which one is active.** Every colour in `tailwind.config.js` is `rgb(var(--color-…) / <alpha-value>)`; the values live in custom-property blocks — `:root` (light), `.dark`, `.high-contrast` — in `globals.css` and `roles.css`. `next-themes` puts the class on `<html>` and the variables re-resolve, so `text-ink-primary` or `border-divide` is correct in all three with no theme variant at the call site. Three `dark:` uses remain in the app, none on a token of ours: `dark:prose-invert` in the docs accordion, which styles the Tailwind typography plugin, and the `dark:hidden` / `dark:block` pairs in `Logo.tsx` and `ClubsMapPreview.tsx` that swap a light image for a dark one. **A `dark:` prefix on a themed token is a bug**: it pins the value and breaks high contrast. **A token is an `R G B` triplet, never a colour**: write `rgb(var(--color-divide))` wherever one is used outside a Tailwind colour utility (an arbitrary shadow, an inline style). A bare `var(--color-divide)` is an invalid colour and the declaration silently does nothing — that left the pinned table column with no edge and the level cards with no hover outline. And a value MapLibre or an SVG presentation attribute needs is resolved first: `useMapColours` reads the roles off the document, and the court sets SVG colours through `style`, since an attribute does not resolve `var()`.

On top of the tokens sits a **surface context system**, which is runtime and does live partly in the Tailwind config. The structural classes `.surface-base` / `.surface-subtle` / `.surface-raised` each set their own background _and_ publish `--surface-bg` and `--surface-inset`. Utilities defined in `tailwind.config.js` read those — `.bg-surface-own`, `.bg-surface-inset`, `.scroll-shadow-x` — so a component can say "one step above whatever I am sitting on" without knowing where it was mounted. Elevation runs base → subtle → raised and must not be skipped or reversed. **`raised` is the ceiling**: it publishes `--surface-inset` as _itself_, so `bg-surface-inset` inside a `surface-raised` ancestor is a no-op.

**Only the page header card is filled.** Content on the page — a `Card`, an `InfoBox`, a table, a list panel — sits on `surface-base` with a border at most: no fill, no `shadow-card`. The one exception is `Card variant="header"`, which the detail-page headers use (`EntityHeader`, `OrganizationHeader`, `ChampionshipHeader`, `MatchHero`), so the page's identity is its one grey block. A fill otherwise belongs to what floats over the page or takes input — inputs, dropdowns, modals, the map's side panel — and to a clickable card on hover (`Card` adds `hover:bg-surface-inset` to any card with `href` or `clickable`). A new container is flat by default; reaching for `surface-subtle` or `bg-surface-inset` on page content means it is about to break this rule.

`ThemeProvider` (`shared/providers/ThemeProvider.tsx`) is mounted in `app/providers.tsx`, registers `["light", "dark", "high-contrast"]` and defaults to `system`: a first visit gets `light` or `dark` from the device's `prefers-color-scheme`, and a theme picked in the header then sticks. The picker offers no way back to `system`; it shows the theme `system` resolved to. Adding a fourth theme means a new class block in `globals.css` overriding only what differs, plus its name in that array. `suppressHydrationWarning` is set on `<html>` to suppress the inevitable mismatch between the server-rendered class and the client-resolved theme. `Logo` does not read the theme: it renders both its light and dark images and CSS shows one, so the server HTML is already right. The header's `ThemePicker` reads the theme only inside the settings popover and the phone menu sheet, which render after hydration.

### CVA component variants

Reusable primitives use **class-variance-authority (CVA)** to define typed variant APIs. The pattern keeps all Tailwind classes co-located with the component, avoids conditional class strings in consumer code, and makes the variant contract explicit via TypeScript.

The `Button` primitive illustrates the approach:

```typescript
const buttonVariants = cva(BASE, {
  variants: {
    variant: {
      primary:
        "rounded-lg bg-solid-primary text-on-solid-primary hover:bg-solid-primary-hover",
      outline:
        "rounded-lg border-2 border-solid-primary text-ink-primary bg-surface-inset hover:bg-tint-primary",
      ghost: "rounded-lg text-ink-primary hover:bg-tint-primary",
      control:
        "rounded-lg border border-divide surface-subtle text-text-emphasis font-medium hover:bg-surface-inset",
      // ...
    },
    size: {
      sm: "h-9 px-3 text-sm",
      md: "h-10 px-4 text-base",
      lg: "h-12 px-6 text-lg",
    },
  },
  defaultVariants: { variant: "primary", size: "md" },
});
```

Components that share a base style but differ in layout context are split into separate components rather than added as variants to a single one. `Button.tsx` exports one component:

- `Button` — universal action primitive (form submits, modal triggers, mutations). No layout knowledge.

Square icon-only actions are `IconButton`, a separate primitive with its own variants. The header's locale switcher, a row of links, is drawn like a `SegmentedControl` from the styles that module exports. Keeping them separate prevents `Button` from accumulating layout-specific knowledge it should not have.

**Navigation is a link, everywhere, and the primitives enforce it.** A `<button>` that calls `router.push` looks identical and behaves worse: no `href`, so no status-bar URL, no middle-click, no open-in-new-tab, no prefetch, and nothing for a crawler to follow. `Card` therefore takes `href` (renders a `Link`, gets the clickable styling for free), and its props type rejects an `onClick`. Where a primitive has no link mode, wrap the `Link` in the variant classes instead — `buttonVariants({ variant, size })` on a `Link` is the established form, used by the home page's map teaser and `ErrorCard`. For links inside a table cell, see `TableCellLink` in the DataTable section.

The `Text` typography primitive follows the same CVA pattern, additionally implementing a **`variantTagMap`** that maps each variant to its semantically correct HTML element. `h1`–`h4` variants render the matching heading tag by default, and `title` renders `<h3>`; `body` renders `<p>`; `caption`, `label`, and `overline` render `<span>`. The rendered element can be overridden with the `as` prop, but the default is always semantically appropriate. The `label` variant defaults to `<span>` rather than `<label>` specifically to avoid accidental form associations — consumers that need a real form label must pass `as="label" htmlFor="input-id"` explicitly.

**A heading's size comes from its variant, never from `className`.** `h1`–`h4` are responsive (`text-lg md:text-xl`), and `tailwind-merge` treats each breakpoint as its own group, so `<Text variant="h3" className="text-base">` replaces only the base size: the heading is `text-base` on a phone and `text-xl` from `md` up. Pick the variant whose base size is the one you want and let it scale; for the title of a compact box (a grid card, a diagram node), which should not scale with the viewport, use `title`, the one fixed-size heading.

**There is no `muted` variant.** The `text-muted` colour is below AA on every surface (2.31:1 on `surface-subtle`), and darkening it to AA would make it `secondary`. So the token is for decorative icons, separators and disabled controls, and `Text`, which is for text, does not offer it. `caption` is the floor. Anything that wants to sit below `caption` in the hierarchy should demote the thing above it instead — a muted/secondary pair becomes secondary/body, rather than reaching further down.

### DataTable

Every table in the app is `DataTable` (`shared/components/table`), driven by a `TableColumn<T>[]`. `DataTable.tsx` exports `DataTable`, `TableColumn` and `TableCellLink`, which is all a feature imports. `DataTable` renders the `table`/`th`/`td`/`tr` elements itself, from the CVA definitions in `variants.ts`; `variants.ts` and `SortButton.tsx` are its private pieces, by convention: no lint rule blocks importing them.

**Presentation is a closed set of typed variants — there are no `className` props**, on the table, the header, the cells or the rows. This is the CVA rule above applied strictly: a `className` escape hatch on a table is how sibling tables end up framed and striped differently. A look `DataTable` cannot express is a request for a new named variant, reviewed once in `variants.ts`.

**Every table draws the same frame** — `border border-divide rounded-xl`, `TABLE_FRAME` in `variants.ts`. It is drawn on the **scroll container**, not the `<table>`: a border radius on a `<table>` does not clip the rows inside it, so anything painted to the edge squares the corners back off, and a border on the table would scroll away with the content. There is deliberately no prop: whether a table "stands alone" is a judgement call, and leaving it to each call site is how sibling list pages end up framed differently.

Table-level axes:

| Prop           | Values                               | Meaning                                                                                                                                                                                                                         |
| -------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `density`      | `comfortable` \| `cozy` \| `compact` | Cell padding only. Pick by column count — `comfortable` (`px-4 py-3.5`) up to a handful, `cozy` (`px-3 py-2.5`) around eight to ten, `compact` (`px-2 py-1.5`) for a full stat line.                                            |
| `wrap`         | boolean                              | Whether cells may wrap. Separate from `density` so a table can be dense without being forced onto one line.                                                                                                                     |
| `stickyLead`   | boolean                              | Pins the first column while the rest scrolls sideways. Only worth setting when the lead column identifies the row: the box score leads with the player's name, not the jersey number, so the pinned column says who the row is. |
| `emptyMessage` | string, **required**                 | A header with nothing under it and no explanation is never right.                                                                                                                                                               |

There is no zebra axis: rows are separated by the `divide-y` on `TableBody`, and only that. A stripe of `bg-surface-inset` would not show, because `TableBody` is `surface-raised`, the ceiling (see above).

Column-level axes on `TableColumn<T>` — `numeric`, `divider`, `emphasis`, `width` and `from` — apply to the header cell **and** the body cells. `align`, `density`, `wrap`, `width`, `divider`, `numeric` and `from` are declared once in `variants.ts` and shared between `headVariants` and `cellVariants`, so a column's header and its body cells cannot drift apart. Styling a column through a `className` instead reaches only `<td>`, which is what leaves column-group rules stopping below the header row.

**`from: "sm"` drops a column below the `sm` breakpoint**, header and cells together, for a table whose secondary columns would push it past a phone's width. The standings use it for wins and losses, which follow from games played and points; what stays is rank, team, points, games played and point difference under abbreviated headings, the full label kept on an `<abbr title>`.

**Columns of numbers set `numeric`, not `align`.** It applies `tabular-nums` and defaults the alignment to `right`. The first half matters more than it sounds: the UI font uses proportional digits, so `1` is narrower than `0` and a stat column is ragged down its own axis, shifting a pixel or two per row. Lining figures are what make a column of numbers read as a column, and the design system already relies on them in `MatchScore`, `StatValue` and `Stat`. An explicit `align` still wins, for the cases where a numeric column reads better centred — the box score's jersey `number` takes both, being an identifier rather than a quantity.

**Row navigation is `getRowHref`, never an `onClick`.** A `<tr>` with an `onClick` is not focusable, has no role and has no key handler, so the row would be mouse-only. An `<a>` cannot wrap a `<tr>`, so the lead cell's content becomes a `Link` from `@/navigation` (locale-aware) whose `::after` stretches over the row: one tab stop per row, a focus ring around the whole row, and real link behaviour — Enter, middle-click, open-in-new-tab, a status-bar URL. Pass `getRowLabel` whenever the lead cell does not identify the row; a date does not. Row hover is derived from `getRowHref` rather than being its own prop, so a row cannot advertise a click it does not have.

`getRowHref` cannot be combined with `wrap={false}` or with `stickyLead`, and **the props type enforces it** — `DataTableProps` is a union of a navigating variant and a plain one, so either combination is a compile error. Both break the overlay the same way and both do it silently, leaving a working link that has quietly shrunk to the lead cell: `wrap={false}` puts `overflow-hidden` on every cell, which clips the overlay, and `stickyLead` makes the lead `<td>` a positioned element, so the overlay's `inset-0` resolves against that cell instead of the `relative` `<tr>`. The union is what holds this — a comment could not, since nothing would fail when someone wrote the combination.

**The tables that cannot take a row link use `TableCellLink`.** A table that refuses `getRowHref`, like the box score with its pinned lead column, still needs its rows reachable, and a `<button>` calling `router.push` is not navigation (see the link rule above). `TableCellLink` is the fallback, a real `Link` scoped to the one cell that identifies the row. It lives in the table module rather than at the call sites for the same reason `DataTable` takes no `className` — table link presentation is the module's to own. Its focus ring uses `ring-offset-1`, not the usual `2`: cells are as tight as `px-2 py-1.5` at `compact` density and the ring has to fit inside that padding, because `wrap={false}` puts `overflow-hidden` on the cell. Prefer `getRowHref` wherever the table can accept it; the whole row is the better target.

**The header has no fill.** A mid-tone brand band behind the labels put them at 2.86:1 in the light theme, below the 4.5:1 AA needs for body text and below even the 3:1 large-text floor. It separates itself typographically instead: the shared `overline` token over the same hairline the rows use, with no local override — `overline` itself carries `text-text-body` (see below), which is 6.87:1 on surface-subtle and stays recessive against the cells' `text-text-emphasis`.

**`overline` is `text-text-body`, and that is a contrast decision, not a taste one.** The variant is 12px semibold by definition, so it needs the full 4.5:1 — the large-text exemption starts at 18.66px bold or 24px. `text-text-secondary` (#6b7280) would be 4.39:1 on surface-subtle and 3.90:1 on surface-raised, below AA on every Card. `text-text-body` (#4b5563) is 6.87:1 and 6.11:1 on those two surfaces and rises in the dark and high-contrast themes, where the token inverts. Because the colour lives on the variant, a consumer overriding it must beat `Text`'s own `<span>`: a colour on a parent element is only inherited, and loses.

**Wide tables get a scroll affordance and a pinned lead column, but no sticky header.** The affordance is the `.scroll-shadow-x` utility (`tailwind.config.js`): edge shadows that appear only while there is content past that edge, built from `background-attachment: local, local, scroll, scroll` — two covers painted in the container's background that scroll with the content and hide the shadow beneath them at either extreme. It is pure CSS on purpose, because `DataTable` renders inside server components and a JS overflow observer would push a `"use client"` boundary onto every table in the app.

A sticky `<thead>` was considered and **rejected**. It cannot stick to the viewport from inside the scroll container: setting `overflow-x: auto` forces the used value of `overflow-y` to `auto` as well, so the header positions against that container's scrollport — which, its height being content-driven, never scrolls vertically, so the header never engages. Making it work means giving the table a `max-height` and turning it into a bounded scroll region, and at present row counts (standings ~14, box score ~12) a `70vh` cap never engages on a desktop window either. That is an axis that does nothing, permanently coupling a `max-height` into the API, which is the opposite of the closed-variant discipline above. Revisit if row counts grow; the sticky _lead column_ is what makes the box score usable narrow.

The empty row deliberately does **not** use `feedback/EmptyState`. That component renders its title as `<Text variant="h3">`, and every table already sits inside a `Section` with an `<h2>`; nesting a heading that describes an absence inside the section's own table would pollute the document outline, and its icon/description/action slots are dead weight in a `<td>`.

---

## Map integration

The interactive France map is built with **react-map-gl** (v8), which wraps **MapLibre GL** and provides a React component API over it. Turf.js (`@turf/centroid`) is used for label placement — computing the centroid of each region and department polygon so club-count labels are positioned at the visual centre of each boundary shape.

### Data loading

All map data — the leagues and committees, each carrying its club count, and the full club list — is fetched server-side in the map page's `Promise.all` call and passed as props to `ClubsMap`. There is no lazy loading by zoom level or viewport; the full dataset arrives with the initial server render. The map page is `force-dynamic`; its three fetches are held in the Data Cache for 24 hours (`ServerRevalidate.REFERENCE`), reflecting that club geography changes rarely.

GeoJSON boundary data for regions and departments is served as static assets bundled with the frontend, keeping the backend and database free from geometry concerns. The two files (`public/geojson/regions.json`, `departments.json`) are simplified for the zooms they are drawn at, which end at 8.5, where a pixel is about 400 m: 10% of the source's points, coordinates rounded to 0.001° (about 100 m), every shape kept, 0.12 MB together once compressed. To make them again from full-detail files, keep the `code` and `nom` properties and run, per file, `npx mapshaper@0.6 <source>.json -simplify 10% keep-shapes -o precision=0.001 <name>.json`. The club-count labels sit at each shape's centroid, so a change to the shapes moves them slightly. A browser keeps the files for a day (`Cache-Control` in `next.config.js`).

### SSR exclusion

`MapLibreClubsMap` is loaded via `next/dynamic` with `ssr: false`. MapLibre GL requires browser APIs that are not available in the Node.js server environment, so the component is excluded from SSR entirely. `ClubsMap` wraps the dynamic import and shows `LoadingMap`, a spinner filling the box the map will occupy, while the bundle loads on the client. The server-fetched data is passed through `ClubsMap` as props so it is available immediately when `MapLibreClubsMap` mounts — the map renders with data on first paint rather than waiting for a client-side fetch.

### Zoom-based layer switching

Three layers are rendered based on the current zoom level, controlled by `ZOOM_THRESHOLDS` constants:

- **Below `ZOOM_THRESHOLDS.DEPARTMENTS`** — `AreaLayer` draws the regions, with each region filled and labelled with its club count.
- **Between `ZOOM_THRESHOLDS.DEPARTMENTS` and `ZOOM_THRESHOLDS.CLUBS`** — `AreaLayer` draws the departments, with per-department club counts.
- **Above `ZOOM_THRESHOLDS.CLUBS`** — `ClubsLayer` is shown, rendering individual club markers with MapLibre's built-in clustering. Clicking a cluster calls `getClusterExpansionZoom` and zooms in; clicking an individual marker opens a `Popup` with club details.

Region and department labels are generated via `generateLabelFeatures`, which computes centroids from the GeoJSON feature collection and attaches the club count for each shape. Labels are recomputed with `useMemo` whenever the active layer or data changes.

### Map tile source

The map uses OpenStreetMap raster tiles, configured inline as a MapLibre style object. There is no external style provider or API key required. The tiles come from `tile.openstreetmap.org` under OSM's [tile usage policy](https://operations.osmfoundation.org/policies/tiles/): that exact hostname, the attribution on the map (#1107), and normal interactive viewing only, which a few `/map` visits a day are. Access is best effort and may be blocked without notice; a provider with a key would be the answer if that ever happened.

The tiles are drawn light; the dark themes recolour them with MapLibre's raster paint (`BASEMAP_PAINT` in `basemap.ts`): `raster-brightness-min` above `raster-brightness-max` inverts light and dark, and a 180° hue rotation turns the hues back so water stays blue. High contrast drops the colour entirely. The layers above — regions, departments, club clusters and markers — take their colours from the colour roles through `useMapColours`, which reads them off the document and reads them again when the theme class changes, since MapLibre paints with literal colours.

### Search

A `SidePanel` sits over the map and provides a search input. Results come from `useSearch`, text matching against the club list, and feed both the side-panel list and the club markers. Clicking a club in the side panel sets the view state to zoom to that club's coordinates and opens its popup: name, town and postcode, département, and a link to the club's page — no contact details, which the club page leaves to FFBB's own.

---

## Shot chart

The shot chart is a custom SVG renderer built in React, using D3 for coordinate scaling and geometry. It renders a FIBA half-court (15m × 14m) from scratch as composable SVG components, then overlays shot data in one of two display modes.

### Court rendering

The court's lines are drawn by `CourtMarkings.tsx`, in four parts: the outline, the lane, the basket and the three-point line. Every position is written in court metres and turned into pixels through the chart's scales, and every line takes the same 5 cm stroke.

All coordinates are defined in real-world metres and converted to SVG pixel space via `xScale` and `yScale` functions passed as props. Stroke widths scale proportionally with SVG width (`(LINE_WIDTH * svgWidth) / COURT_WIDTH`) so the court renders correctly at any size without fixed pixel values.

The court follows the theme. Floor, markings and zone figures take the `court-floor` / `court-line` / `court-label` tokens (a dark parquet with cream lines in dark, white on black in high contrast), and the shot marks take the `event-made` / `event-miss` label colours. Static markings use the Tailwind classes (`stroke-court-line`); an element given a colour as a value — the zone outlines in `HotspotZoneShape` — sets it through `style` with `COURT_COLOURS`, because an SVG presentation attribute does not resolve `var()`. Zone figures carry a floor-coloured halo (`paint-order: stroke`) so they read over any heat colour.

Court geometry constants (`BASKET_X`, `BASKET_Y`, `COURT_WIDTH`, `PAINT_HEIGHT`, `THREE_PT_RADIUS`, etc.) are defined in `features/shot-chart/constants/courtConstants.ts` and shared across both the court renderer and the zone system.

### Display modes

Two overlay variants are implemented, each with its own header and overlay component:

- **Scatter** — plots individual shot attempts as points, colour-coded by make/miss. `ScatterOverlay` renders one SVG element per shot event.
- **Hotspots** — aggregates shots into named court zones and shades each zone by attempts and renders `ZoneStatLabel` elements printing its make rate; `HotspotsLegend` explains the shading. `ShotChart` bins the shots once (`binHotspots`) and hands the per-zone stats (made, missed, total and FG%, computed there once) to `HotspotsOverlay`, which draws each zone through `HotspotZoneShape`, and the busiest zone's total to the legend.

`SeasonShotChart` in `variants/`, on the player and team pages, draws hotspots, at most 448px wide; scatter is the per-match view in `ShotModal`. A grid heatmap is deliberately absent: a team's season is a few hundred shots, so a fine grid is mostly empty cells with a busiest cell of three, while zones aggregate enough attempts for each colour and percentage to mean something.

### Zone system

The hotspot zones live in `utils/overlays/hotspots/hotspotZones.ts`. Thirteen zones cut the half court in rings by distance from the basket, then by direction:

- **Paint:** the restricted area (the no-charge semicircle), then the rest of the paint split by a circle 3 m from the basket (`paint_short`, `paint_long`).
- **Baseline band:** below `ARC_Y`, where the straight part of the three-point line ends. It holds the corner threes and, inside them, the baseline two-pointers.
- **Above the band:** a centre column between the two lines from the basket through the paint's top corners, and a wing on each side, in both the two-point and the three-point ring.

`classifyShot(x, y)` is the only rule that decides a zone. Each entry of `HOTSPOT_ZONES` carries its outline (`rings`, in metres; a second ring is a hole, which is how the short paint goes around the restricted area), built from the same boundaries, and where its label sits. The outlines tile the half court with no overlap and no gap, so a shot is always counted in the zone drawn under it; `hotspotZones.spec.ts` checks this on a 5 cm grid over the whole half court.

### Rendering context

The chart itself (`ShotChart`, `components/shot-chart/index.tsx`) is a client component: it sizes the SVG from its container's measured width. `SeasonShotChart`, the wrapper the team and player pages use, is not, so those pages render it from a server component. The chart takes plain `ShotEvent` points (`x`, `y`, `made`, from `shared/types`) and knows nothing about match events, so `shot-chart` imports from no other feature. The team and player shot endpoints return those points as they are, `made` decided on the backend (`MADE_SHOT_TYPES`); a match's shots come from its events, which `groupShotEventsByPlayer` reduces to points by the event config's category. Tooltip positioning is handled by `getTooltipPosition.ts`, which keeps the tooltip within the SVG bounds regardless of where on the court the user hovers.

---

## Bundle side effects

`apps/frontend/package.json` declares `"sideEffects": ["*.css"]`. It is the assertion that no module in this application does work at import time except the stylesheets, and it is what lets webpack drop the exports of a module a route does not use.

Without it, webpack falls back to analysing each module's source and treats any top-level call it cannot prove pure as a side effect — `cva(...)`, `createContext(...)`, a module-scope `new` — which describes most of the design system. Without the field, those modules would be kept in every bundle that imported them, used or not.

The maintenance rule this creates: **a module that genuinely runs work when imported must be listed in the array**, or it will be dropped from any bundle that does not use one of its exports. Today no module does. A polyfill, an analytics registration, or anything imported as a bare `import "./x"` for its effect alone is not safe, and adding one means adding it here.

---

## Supported browsers

`browserslist` in `apps/frontend/package.json` is the support floor: Chrome and Edge 111, Safari and iOS Safari 16.4, Firefox 115. The first three are the oldest versions Next.js 16 supports; Firefox 115 is above its minimum (111), and is the extended-support release for Windows 7 and 8.1, where Chrome and Edge stop at 109. Next compiles to this floor, and lint checks against it. Do not lower it below what the installed Next.js supports.

**TypeScript does not check browser APIs.** The ES2021 target blocks newer _language_ APIs — `Object.groupBy` fails typecheck — but the `dom` lib declares every API current browsers have, whatever the target. `AbortSignal.any` passed typecheck and broke every client-side query on Safari before 17.4.

Lint covers it in two layers. `compat/compat` (eslint-plugin-compat) flags web APIs the floor lacks, from MDN and caniuse data. That data has gaps — it does not know `AbortSignal.any` — so `no-restricted-properties` names it explicitly in `eslint.config.mjs`. When compat misses an API that bites, it goes on that list.

Spec files are exempt: they run in Node, and `shared/api/request.spec.ts` deletes `AbortSignal.any` to prove `request()` works without it.

---

## Error handling

Errors are caught in three places, depending on where they happen.

**A failed server fetch on a dynamic page: `withServerErrorState`**

Every dynamic page that fetches server-side wraps its default export in `withServerErrorState` (`shared/components/feedback`). Its fetches run at the top of the page function, before any JSX is returned, so the wrapper's `try/catch` catches all of them. On an error it captures it to Sentry and renders `ServerErrorState`: a **200** with an error card and `noindex`, inside the chrome. `error.tsx` cannot do this: a throw during the server render of the shell reaches no `error.tsx`, because those boundaries are React class components and the server renderer never calls `getDerivedStateFromError`, so Next would answer with an empty document. A backend outage is still alerted on, by the blackbox probe against `/api/health`.

The page's `generateMetadata` runs as a separate function, so it is wrapped separately, in `withServerErrorMetadata` (`shared/utils`), which returns empty metadata on an error.

Inside the page, each fetch ends in `.catch(handleServerError)`. An `ApiError` with `statusCode === 404` calls Next's `notFound()`, which renders the nearest `not-found.tsx`. Any other error is logged with its `x-request-id` and re-thrown. Both wrappers call `unstable_rethrow` first, so the throws that `notFound()` and `redirect()` use to interrupt the render pass through.

**A failed server fetch on an ISR page: let it throw**

The detail pages that export `revalidate` (match, team, player, club, league, committee) use neither wrapper. Next caches whatever an ISR page returns, so a wrapped one would save the error card over the good copy and keep serving it once the backend is back. When the render throws, Next keeps the last good copy and tries again within 30 seconds. A page with no copy yet answers an uncached **500** with an empty document; the browser then renders `error.tsx`'s card, inside the chrome, so without JavaScript the page is blank. `withServerErrorState.spec.ts` fails when a page exporting `revalidate` uses a wrapper.

A fetch the page can do without ends in `.catch(handleOptionalServerError)` instead: the failure is logged, the page gets `null` and says the information is unavailable. The standings of an upcoming match are the one case. That page is kept for its usual 60 seconds, so the standings come back with the next render.

**A client render error, or an ISR page's server error: `error.tsx`**

These are caught by the nearest route boundary: `(chrome)/error.tsx` for the data pages, the site pages and home, `(fullscreen)/error.tsx` for the map. Each renders inside its group's layout, so the chrome stays, and shows a translated error card with a retry button (Next's `retry` prop, which fetches the page again; `reset` would not). The error is captured to Sentry in a `useEffect`.

**An error in the root layout: `global-error.tsx`**

The root `global-error.tsx` catches errors that escape the whole React tree, typically a crash in the root layout. It renders outside any Next.js infrastructure, so it cannot use `useTranslations` or any layout component. It captures the error to Sentry and renders Next.js's built-in error page.

**API error normalisation — `ApiError`**

Every failed request throws an `ApiError`, on the server and in the browser alike: `request` builds one with `toApiError` from a non-2xx response — its status, the backend's error envelope when the body is one, and the `x-request-id` header — and in the browser a request that got no response becomes one with `statusCode: 0`. `safeFetch`, used for the static GeoJSON assets, builds its errors the same way. TanStack Query hooks type their error generics as `ApiError`, so components can inspect `error.statusCode` directly without defensive casting.

---

## Known limitations

**Design token inconsistency.** The `(public)` data pages use the semantic token system consistently. The docs page's accordion uses Tailwind's `prose-gray` rather than a token, so that page is not fully covered by the token system.

**No client-side error boundary below the route level.** Errors in client components are caught at the nearest route boundary, which covers the entire route. There are no finer-grained error boundaries around individual sections of a page, so a rendering error in one widget takes down the whole page rather than degrading gracefully.

**Internationalisation covers two locales.** The app supports `en` and `fr`, declared once in `locales.ts` and read from there by `navigation.ts` (next-intl routing), `i18n.ts` (request-config validation), the `[locale]` layout (`generateStaticParams` and its 404 guard) and `sitemap.ts`. Adding a locale means editing that one file and adding `messages/<locale>/*.json`.

The proxy's `matcher` (`proxy.ts`) names no locale: it matches every path without a dot, so a new locale is routed with nothing to edit. `npm run check:messages` reads the declared list and fails when a locale has no messages directory, when a directory exists for a locale nobody declared, when a key is missing on one side, or when a translation drops or adds an ICU argument (read with `@formatjs/icu-messageformat-parser`, the parser next-intl formats with). It compares against the declared list, not against the directories on disk — discovering locales by listing directories is what lets an entire locale be deleted with nothing left to compare against.
