// apps/frontend/features/matches/hooks/useCompetitionToday.ts
"use client";

import { useSyncExternalStore } from "react";

import { competitionToday } from "@/shared/utils/matchDate";

/**
 * Today does not change under a page often enough to subscribe to.
 *
 * @returns an unsubscribe that does nothing
 */
const subscribe = () => () => {};

/**
 * Today's competition day, read in the browser. The server answers `null`: a
 * cached page's HTML would otherwise carry the day it was rendered on, and
 * hydrate against a different one after midnight.
 *
 * @returns today as `YYYY-MM-DD` in the competition's zone, or `null` while rendering on the server
 */
export function useCompetitionToday(): string | null {
  return useSyncExternalStore(subscribe, competitionToday, () => null);
}
