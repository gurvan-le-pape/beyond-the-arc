---
description: The site. Rules with their checks, then the library traps.
paths: ["apps/web/**"]
---

# Web

Model page: `src/app/[locale]/matches/[id]/page.tsx`. Copy it (skill `add-page`). What each page holds in its address: `docs/addresses.md`. All three come in step 5.

| Rule | Checked by |
|---|---|
| A page answers at one of the 17 approved addresses; old ones are "not found" | test over the route list, to write |
| Each page path has its keeping length: 5 s, one hour or none, set by path | test over routes and configured headers, to write |
| No cookie, nothing per visitor in a server page; `localeCookie: false` | lint (no `cookies()` in pages), to write; journey: no `Set-Cookie` |
| A failed server read fails the page with an error status, never a 200 | journey with the API broken |
| Browser regions show waiting, empty, failed, out of date; empty only from a real answer | journeys through the API stand-in |
| Pages are drawn per request; only pages without data are built ahead; the build runs with no API | CI build with the API stopped, to write |
| The browser asks the API only for live figures, search as you type, the clubs map and the shots | lint: query hooks only in those regions, to write |
| Only `shared/live` asks again or opens a stream; refused streams fall back to asking every 2 s | lint (no `refetchInterval`, `setInterval`, `EventSource` elsewhere), to write |
| Features import only lower layers (clubs < competitions < matches < teams, players < search, site); `shared/` imports no feature | dependency-cruiser |
| A page file reads its data once and only returns its sections (no state, hooks, formatting) | lint on `page.tsx`, to write |
| A composite's parts stay private behind its `index.tsx` | `enforce-component-folder-structure`, `no-cross-composite-import`, to port |
| File layout, named props, file naming, no mixed type file | `enforce-component-file-layout`, `enforce-named-props`, `enforce-file-naming`, `no-mixed-type-file`, to port |
| One place per page reads and writes its address; defaults left out, one order; unreadable value ignored, unknown one 404; typing adds no Back step | lint (`useSearchParams`, `searchParams` only there), to write; its unit test |
| No colour or size outside the tokens; contrast pairs hold | lint (no raw colour, no arbitrary value), to write; token build in CI |
| Every word in the message files, both languages complete; the translator never passed | `messages.spec.ts`; `no-translator-prop`, to port; lint against JSX text with letters, to write |
| `/` sends a French browser to `/fr`, others to `/en`, never kept; the language switch keeps the view; each page names its twin | journey, to write |
| Dates in Paris time, set once in next-intl's configuration | lint: no `timeZone` or `toLocale*` elsewhere, to write |
| MapLibre only on the Clubs page; the other maps drawn on the server | dependency-cruiser, to write |
| Pages within their measured weight and drawing time (+10% needs a line in the PR); on five pages LCP 2.5 s, CLS 0.1, INP 200 ms | CI script-weight check, to write; drawing time in the step 7 rehearsal and load test; Sentry for real visits |
| Fonts served by the site, Latin only | review |
| One robots list makes `robots.txt` and the Cloudflare rule; no player or match in the sitemap | test: both made from the list, to write |
| Browser floor: Next 16's, Firefox 128 | `eslint-plugin-compat`, to port (JavaScript only) |
| Every journey page passes axe, keyboard and 200% text, three themes, two widths | journeys at one width in light, to write; all themes and widths on the five pages |
| Controls and basketball vocabulary import no service, query or translation; no component imports a service | dependency-cruiser, to write |
| `"use client"` only where state, effects or events are used | lint: a client file with no hook and no `on…` prop, to write |
| `createContext` only in the providers (language, theme, query client) | lint, to write |
| No `className` prop on a control | lint, to write |
| No state set from props in an effect | react-hooks `set-state-in-effect` |
| Each of the 13 leagues and 96 committees has its logo, named by number, except the two Corsica committees (outline) | test, to write |
| Every shared component and variant appears in the design system example page | test, to write |

Kept as today: jsx-a11y, react-hooks (`rules-of-hooks`, `exhaustive-deps` by name), sonarjs, the complexity limits.

## Read in review

- A section is named after the approved preview's section, in its order. A new page comes with its journey, and matches its approved views (skill `v1-before-push`).
- A component gets the smallest data it draws; a browser part stays a small leaf (everything passed to it is sent to every visitor).
- Pages of the same kind (Team, Player, Club) put comparable things in a comparable order. A difference has a reason; a component is never made only to match a count of headings.
- Data goes down, events come up. A value that can be worked out is worked out while drawing, never stored.
- At full time a match page stays still and offers the finished view.
- An `age` or a height that is `null` is left out, never explained by a guess.
- A `no_result` match reads "Not played", with no score; one past its start, not yet played, "Starting late". Target WCAG 2.2 AA. No global store; a hook only connects to something outside.

## Library traps

From each library's documentation at the version named. Tailwind read 2026-12-24, the others 2026-12-27. "Tried" marks what was also run.

**Next 16.5.** `params`, `searchParams`, `cookies()`, `headers()` are promises. A page drawn per request gets `private, no-cache, no-store` unless a `Cache-Control` is already on the response, so lengths are set by path in `next.config` or `proxy.ts`. **A length set that way is also sent with that page's 500 and 404, and with a 200 whose streamed part failed** (tried, both places); only a page without one fails with `no-store`. So the cache in front keeps 200s only, and a read that decides the page is awaited outside `<Suspense>`. `proxy.ts` replaces `middleware.ts`, Node only, and refuses a `runtime` setting. Turbopack builds: a `webpack` key fails the build, one added by a plugin too. A `catch` around `notFound()` or `redirect()` calls `unstable_rethrow` first.

**React 19.3.** `ref` is a prop, no `forwardRef`. `"use client"` marks a module and all it imports; props crossing it must be serialisable.

**Tailwind 4** (upgrade guide, read 2026-12-24). `@import "tailwindcss"`, theme in CSS `@theme`; a JS config is not detected, only loaded with `@config`. Scales moved one name: v4 `shadow-xs`, `rounded-xs`, `blur-xs` are v3's `-sm`, v4 `-sm` is v3's bare name. `outline-none` now really sets `outline-style: none`; v3's invisible outline is `outline-hidden`. Important is a suffix, `flex!`. Border and `ring` default to `currentColor`; `ring` is 1px, `ring-3` is v3's ring. Gone: `bg-opacity-*` and the other `*-opacity-*`, `flex-grow-*`, `flex-shrink-*`. A variable in a class is `bg-(--x)`, not `bg-[--x]`. `hover:` applies only on devices that hover. Source is scanned as text: `` `text-${x}` `` gives nothing. PostCSS plugin `@tailwindcss/postcss`.

**next-intl 4.17.** `useTranslations` works in any non-async component, server ones too; async ones await `getTranslations`. The request configuration reads the language from `next/root-params` (`await rootParams.locale()`, then `hasLocale`, else `notFound()`); `setRequestLocale` and `requestLocale` are the legacy way, not to be used. `next/root-params` works in server components only, not in route handlers, server actions or client files, and its types come from `next dev`, `next build` or `next typegen`. Links and router come from `createNavigation`, not `next/link`. `timeZone` belongs in the request configuration.

**Sentry 11.28.** `sendDefaultPii` is gone, and everything is collected by default: visitor, cookies, headers, bodies, query. `sentry.options.ts` names each category off, typed `ExhaustiveDataCollection` so that a new one fails the build (tried). A failed source map upload does not fail the build unless `errorHandler` throws (tried).

**React Aria Components 1.23.** Popovers portal to `<body>`, under a native `<dialog>`'s top layer: an overlay that holds a popup is RAC's `Modal`. A `"use client"` file turns every helper it exports into a client reference: style functions a server part calls live in a plain `*Styles.ts`.

**TanStack Query 5.** One object argument. `gcTime`, `isPending`, `throwOnError`, `placeholderData: (p) => p`. No `onSuccess`, `onError` or `onSettled` on `useQuery`; mutations keep them. No retry on the server. A `QueryClient` at module scope is shared between server requests.

**MapLibre 6, react-map-gl 8.** Import from `react-map-gl/maplibre`; `maplibre-gl` has no default export. Before the first map: `setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString())`, or GeoJSON sources stay empty without an error. A content policy allows that worker (`worker-src 'self'`). `initialViewState`, not a controlled `viewState`. Memoise source data and layer styles. Coordinates `[lng, lat]`.

**TypeScript 6.0.** `types: []` by default: name `node` or test types in the tsconfig. No `baseUrl` (deprecated, an error unless silenced); `paths` start with `./`. `strict` is the default. `noUncheckedIndexedAccess` is not: we set it: read test items through `take`.
