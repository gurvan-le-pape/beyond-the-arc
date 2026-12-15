// apps/frontend/shared/types/ShotEvent.ts
import type { components } from "./api.generated";

/**
 * A shot, positioned in half-court metres, and whether it went in: the
 * backend's `ShotDto`, which the team and player shot endpoints return and a
 * match's events are reduced to (`groupShotEventsByPlayer`).
 *
 * The frame: the origin is the baseline corner, `x` runs across the court's
 * 15 m width and `y` from the baseline towards half-court over 14 m. The
 * basket sits at `x` 7.5, `y` 1.575 (`BASKET_X` / `BASKET_Y`), and the
 * three-point arc is 6.75 m from it.
 *
 * Not `xMeters`/`yMeters`: a unit suffix states half of what a reader needs and
 * the less important half, since a coordinate means nothing without its origin
 * and no suffix can carry that.
 */
export type ShotEvent = components["schemas"]["ShotDto"];
