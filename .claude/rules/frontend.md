---
description: Next.js 16, React 19, TanStack Query 5 and next-intl 4 — version traps, then this project's frontend conventions.
paths:
  - "apps/frontend/app/**"
  - "apps/frontend/features/**"
  - "apps/frontend/shared/**"
  - "apps/frontend/messages/**"
  - "apps/frontend/*.ts"
  - "apps/frontend/next.config.js"
---

# Frontend

Upstream sections describe the libraries. *Project conventions* says how this repository uses them, each line tagged with where it comes from. What the tags mean, and how much weight each part carries: `CLAUDE.md`, *Rule files*.

## Upstream: Next.js 16, App Router

The installed version's own docs are in `apps/frontend/node_modules/next/dist/docs/`.

- `params`, `searchParams`, `cookies()`, `headers()` and `draftMode()` are promises, with no synchronous access left. In a client component, unwrap with `use()`.
- `fetch` is not cached by default. Without a cache option, on a route with no request-time API, it runs once, at build. Two identical calls in one render are deduplicated, unless they pass a `signal`.
- The lowest `revalidate` among a route's layouts, page and fetches applies to the whole route. The exported value must be a literal: `600`, not `60 * 10`.
- Two caching models exist. `use cache`, `cacheLife` and `cacheTag` need `cacheComponents`, which rejects the `dynamic`, `revalidate` and `fetchCache` exports. Do not mix advice from the two.
- `revalidateTag` takes a second argument. A Route Handler's `GET` is not cached by default.
- `proxy.ts` replaces `middleware.ts` and always runs on Node.js. The Edge runtime is deprecated: do not export `runtime`.
- Turbopack builds and serves. A `webpack` key in the config, a plugin's included, makes `next build` fail.
- `next build` does not lint, and no longer prints route sizes. `next dev` writes to `.next/dev`, so it can run beside a build.
- A parallel-route slot needs a `default.tsx`. `next/image` allows only quality 75 unless `images.qualities` says otherwise, and `images.domains` is deprecated.
- What `notFound()`, `redirect()` and a dynamic `fetch` throw steers the render: a `catch` around them calls `unstable_rethrow` first.

## Upstream: React 19

- Gone: `propTypes`, `defaultProps` on functions, string refs, `findDOMNode`, `ReactDOM.render`, `react-dom/test-utils`.
- `ref` is a prop: no `forwardRef`. `useRef()` needs an argument. `useFormState` is `useActionState`. JSX types are under `React.JSX`.
- `"use client"` marks a module and everything it imports. Props crossing the boundary must be serialisable.

## Upstream: TanStack Query 5

- One object argument everywhere. `cacheTime` is `gcTime`, `isLoading` is `isPending` (and `isLoading` now means the first fetch in flight), `keepPreviousData` is `placeholderData: (previous) => previous`, `useErrorBoundary` is `throwOnError`, `Hydrate` is `HydrationBoundary`.
- `useQuery` has no `onSuccess`, `onError` or `onSettled`; `useMutation` keeps them. `useInfiniteQuery` requires `initialPageParam`.
- Data in `initialData` counts as fresh for `staleTime` from the mount, unless `initialDataUpdatedAt` says otherwise.
- A `QueryClient` at module scope is shared between requests on the server.

## Upstream: `fetch`

- It resolves on a 4xx or 5xx and has no default timeout.
- `AbortSignal.any` reached Safari in 17.4, above this project's `browserslist` floor, and TypeScript does not say so.

## Upstream: next-intl 4

- The split is async or not, not server or client. `useTranslations` works in any non-async component, Server Components included, and does not make one a client component. An async component or `generateMetadata` awaits `getTranslations`.
- `setRequestLocale` comes before any other next-intl call in a layout or page. Without it the route renders dynamically, and a page under ISR can fail.
- `Link`, `useRouter` and `usePathname` from `next/link` and `next/navigation` lose the locale prefix: `createNavigation` wraps them.
- `next-intl/server` throws when a client module imports it.

## Project conventions

How the frontend is organised is stated once, elsewhere: folders, placement, layers, imports, names and docstrings in `docs/frontend-conventions.md`; fetching, caching, errors, strings and colours in `docs/frontend.md`. What follows is stated only here.

**Components**

- `[project]` Two layers. `shared/components/primitives/` owns look, focus and ARIA, and knows no feature, fetches nothing and holds no message key. A feature component owns data, copy and composition, and does not re-derive a primitive's keyboard behaviour.
- `[project]` A primitive that takes a `className` merges it with `cn`. One whose look is a closed set of typed variants takes none, on itself or its parts: another look is a new variant, not an escape hatch.
- `[project]` Keep a primitive's props few: a change to one is a breaking change for every consumer.

**Errors**

- `[project]` The frontend chooses the copy, from the messages. No component reads `error.message`: it is the backend's or a library's, untranslated. A query's `isError` selects a state; it is not copy.
- `[project]` Two tiers. When the rest of the page still works, the call site says what failed. When the render itself is dead, `error.tsx` owns the copy.

**Routes**

- `[project]` A file under `app/` handles params, metadata, `setRequestLocale` and composition. Logic and long JSX belong to the feature.
- `[project]` `cacheComponents` is off: caching is `fetch` options and segment exports.

**Languages**

- `[project]` `en` and `fr` are both first-class: neither is the translation of the other, and one change updates both. `npm run check:messages` fails when their keys differ.
- `[manifest]` next-intl is wired in `locales.ts` (the list), `navigation.ts` (`routing` and the wrapped `Link`), `i18n.ts` (request config) and `proxy.ts`. Its documentation names these files otherwise.

**Names**

- `[project]` No `I` prefix on an interface, no `T` prefix on a type alias. A boolean reads as an assertion: `isReady`, `hasResult`, `canEdit`.
- `[project]` `enforce-file-naming` and `enforce-component-folder-structure` cover `features/` only. A clean lint says nothing about a name in `app/` or `shared/`.

**Sentry**

- `[project]` `instrumentation.ts` initialises the server and `instrumentation-client.ts` the browser. An option goes in `sentry.options.ts`, which both spread, unless it differs by runtime.
