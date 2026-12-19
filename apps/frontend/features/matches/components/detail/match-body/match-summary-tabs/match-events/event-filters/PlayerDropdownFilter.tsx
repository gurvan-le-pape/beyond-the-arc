// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-filters/PlayerDropdownFilter.tsx
"use client";

import { useTranslations } from "next-intl";

import { MultiSelect } from "@/shared/components/primitives/MultiSelect";

import type { PickablePlayer } from "./pickablePlayers";

/** One team's section of the picker. */
interface PlayerSection {
  readonly teamName: string;
  readonly players: readonly PickablePlayer[];
}

interface PlayerDropdownFilterProps {
  readonly home: PlayerSection;
  readonly away: PlayerSection;
  readonly selectedPlayerIds: ReadonlySet<number>;
  readonly setSelectedPlayerIds: (ids: Set<number>) => void;
}

/** The players whose plays the timeline shows: a section per team, by number. */
export function PlayerDropdownFilter({
  home,
  away,
  selectedPlayerIds,
  setSelectedPlayerIds,
}: PlayerDropdownFilterProps) {
  const t = useTranslations("matches");
  const tCommon = useTranslations("common");

  const toSection = ({ teamName, players }: PlayerSection) => ({
    title: teamName,
    options: [...players]
      .sort((a, b) => a.number - b.number)
      .map((player) => ({
        value: player.id,
        label: `#${player.number} ${player.name}`,
      })),
  });

  return (
    <MultiSelect
      label={t("matchEvents.players")}
      hideLabel
      placeholder={t("matchEvents.allPlayers")}
      sections={[toSection(home), toSection(away)]}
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
