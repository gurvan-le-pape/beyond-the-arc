// apps/frontend/features/organizations/clubs/components/map/clubs-map/useLiveClubFilter.ts
"use client";

import { useMemo, useState } from "react";

import { useLiveClubs } from "@/features/organizations/clubs/api/useClubs";

import type { ClubBasic } from "../../../types/ClubBasic";
import type { LiveFilter } from "./side-panel/LiveSwitch";

/**
 * The clubs playing now, followed every 30 seconds while the map is open, and
 * the "Live now" switch that keeps only them on the map and in the list.
 *
 * @param clubs - every club on the map
 * @returns the live clubs and the switch's state for the layers, the switch's
 *   props for the panel, and the clubs it leaves shown
 */
export function useLiveClubFilter(clubs: ClubBasic[]) {
  const [isLiveOnly, setIsLiveOnly] = useState(false);
  const { data: live } = useLiveClubs();
  const liveClubIds = useMemo(() => new Set(live?.clubIds), [live?.clubIds]);
  const shownClubs = useMemo(
    () =>
      isLiveOnly ? clubs.filter((club) => liveClubIds.has(club.id)) : clubs,
    [clubs, isLiveOnly, liveClubIds],
  );
  const liveFilter: LiveFilter = {
    isLiveOnly,
    onChange: setIsLiveOnly,
    liveCount: liveClubIds.size,
  };

  return {
    live: { clubIds: liveClubIds, isLiveOnly },
    shownClubs,
    liveFilter,
  };
}
