// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-filters/PlayerDropdownFilter.tsx
"use client";

import { useTranslations } from "next-intl";

import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { MultiSelect } from "@/shared/components/primitives/MultiSelect";

interface PlayerDropdownFilterProps {
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
  readonly selectedPlayerIds: ReadonlySet<number>;
  readonly setSelectedPlayerIds: (ids: Set<number>) => void;
}

/** The players whose plays the timeline shows: a section per team, by number. */
export function PlayerDropdownFilter({
  homeTeam,
  awayTeam,
  selectedPlayerIds,
  setSelectedPlayerIds,
}: PlayerDropdownFilterProps) {
  const t = useTranslations("matches");
  const tCommon = useTranslations("common");

  const toSection = (team: MatchTeamWithStats) => ({
    title: team.teamName,
    options: [...team.players]
      .sort((a, b) => a.player.number - b.player.number)
      .map((p) => ({
        value: p.player.id,
        label: `#${p.player.number} ${p.player.name}`,
      })),
  });

  return (
    <MultiSelect
      label={t("matchEvents.players")}
      hideLabel
      placeholder={t("matchEvents.allPlayers")}
      sections={[toSection(homeTeam), toSection(awayTeam)]}
      value={selectedPlayerIds}
      onChange={setSelectedPlayerIds}
      className="w-60"
      labels={{
        clear: tCommon("clearSelection"),
        picked: (count) => t("matchEvents.playersPicked", { count }),
      }}
    />
  );
}
