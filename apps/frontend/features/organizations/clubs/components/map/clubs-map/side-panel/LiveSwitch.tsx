// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/LiveSwitch.tsx
"use client";

import { useTranslations } from "next-intl";

import { Switch } from "@/shared/components/primitives/Switch";

/** The "Live now" switch's state. */
export interface LiveFilter {
  readonly isLiveOnly: boolean;
  readonly onChange: (isLiveOnly: boolean) => void;
  /** How many clubs are playing now, whatever the switch says. */
  readonly liveCount: number;
}

/** Keeps only the clubs playing now on the map and in the list, and says how many there are. */
export function LiveSwitch({ isLiveOnly, onChange, liveCount }: LiveFilter) {
  const t = useTranslations("clubs");

  return (
    <Switch
      isSelected={isLiveOnly}
      onChange={onChange}
      label={t("map.liveOnly", { count: liveCount })}
    />
  );
}
