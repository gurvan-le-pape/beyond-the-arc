// apps/frontend/features/competitions/standings/components/live-standings/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { StandingsTable } from "@/features/competitions/standings/components/standings-table";
import type { LiveStandingRow } from "@/features/competitions/standings/types/LiveStandingRow";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import { Switch } from "@/shared/components/primitives/Switch";

interface LiveStandingsProps {
  /** The official table: completed matches only. */
  readonly official: StandingRow[];
  /** The same pool as it stands, live matches counted. */
  readonly live: LiveStandingRow[];
  readonly variant?: "full" | "summary";
  readonly action?: ReactNode;
}

/**
 * A pool's standings, as they stand while one of its teams is playing: each
 * match being played counted at its current score, the teams playing marked
 * Live, and an arrow on each rank that differs from the official one. A
 * switch shows the official table instead. With nobody playing, it is the
 * official table and there is no switch.
 */
export function LiveStandings({
  official,
  live,
  variant = "full",
  action,
}: LiveStandingsProps) {
  const t = useTranslations("competitions.asItStands");
  const [isAsItStands, setIsAsItStands] = useState(true);
  const isBeingPlayed = live.some((row) => row.isPlaying);

  if (!isBeingPlayed) {
    return (
      <StandingsTable standings={official} variant={variant} action={action} />
    );
  }

  return (
    <StandingsTable
      standings={isAsItStands ? live : official}
      variant={variant}
      action={
        <div className="flex flex-wrap items-center gap-4">
          <Switch
            isSelected={isAsItStands}
            onChange={setIsAsItStands}
            label={t("label")}
            size="sm"
          />
          {action}
        </div>
      }
      note={isAsItStands ? t("note") : t("officialNote")}
    />
  );
}
