---
description: Tailwind 3 (not 4), class composition, MapLibre 6 and d3 — version traps, then this project's styling conventions.
paths:
  - "apps/frontend/**/*.tsx"
  - "apps/frontend/styles/**"
  - "apps/frontend/tailwind.config.js"
  - "apps/frontend/postcss.config.js"
  - "apps/frontend/features/shot-chart/**"
  - "apps/frontend/features/organizations/clubs/components/map/**"
---

# Styling, maps and charts

Upstream sections describe the libraries. *Project conventions* says how this repository uses them, each line tagged with where it comes from. What the tags mean, and how much weight each part carries: `CLAUDE.md`, *Rule files*.

## Upstream: Tailwind 3, not 4

A class that does not exist gives no error and no style. When one has no effect, first check that it is not Tailwind 4's.

- Not here: `@import "tailwindcss"`, `@theme { … }`, `@tailwindcss/postcss`, `@config`. Version 3 uses `@tailwind base; @tailwind components; @tailwind utilities;` and `tailwind.config.js`.
- The scales shifted by one name in version 4: its `shadow-xs`, `rounded-xs` and `blur-xs` are `shadow-sm`, `rounded-sm` and `blur-sm` here, and its `shadow-sm` is `shadow`.
- `outline-none`, `bg-opacity-*`, `flex-shrink-*` and `flex-grow-*` are valid here. `outline-hidden` is not.
- The important modifier is a prefix: `!flex`, not `flex!`.
- Class names are found by scanning the source for whole literals. `` `text-${tone}` `` produces nothing: map each value to a complete class. A new source directory must be in the config's `content`.

## Upstream: composing classes

- `clsx` includes conditionally. `tailwind-merge` keeps the last of two conflicting utilities. `cva` declares variants.
- `tailwind-merge` treats each breakpoint as its own group: `text-base` over `text-lg md:text-xl` replaces only the first.
- A utility added in `tailwind.config.js` may need `extendTailwindMerge` to be recognised.
- `next-themes` knows the theme only on the client: markup that depends on it must not differ in the first render.

## Upstream: MapLibre 6 with react-map-gl 8

- Import from `react-map-gl/maplibre`: the path selects the engine. Mapbox examples, styles and tokens do not apply.
- `maplibre-gl/dist/maplibre-gl.css` is required.
- MapLibre 6 ships its worker as a separate module, and the page must give it its URL. Without it the basemap draws and every GeoJSON source silently stays empty.
- `initialViewState` leaves the camera to the map. A controlled `viewState` renders React on every frame of a pan.
- A new object for a source's data or a layer's style makes MapLibre diff it again: memoise both.
- Coordinates are `[longitude, latitude]`.

## Upstream: d3, and drawing to an image

- Only `d3-scale`, `d3-shape` and `d3-scale-chromatic` are installed, not the `d3` bundle: import from them.
- `d3.select` on a node React renders lets two libraries change one subtree. d3 computes; React draws.
- `html-to-image` cannot capture WebGL as it does DOM, and an image from another origin makes the export fail.
- `react-zoom-pan-pinch` is for content that is not a map: MapLibre owns its own gestures.

## Project conventions

Colours, spacing, headings and surfaces: `docs/frontend.md`, *Design system*.

- `[project]` A component names a colour's role (`bg-solid-primary`), never a palette value or a hex code: a raw value does not follow the theme.
- `[project]` `cn` exists once, in `shared/utils/cn.ts`.
