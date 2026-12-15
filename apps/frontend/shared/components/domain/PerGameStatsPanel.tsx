// apps/frontend/shared/components/domain/PerGameStatsPanel.tsx
import { useFormatter, useTranslations } from "next-intl";

import { Section } from "@/shared/components/blocks/Section";
import { StatGroup } from "@/shared/components/blocks/StatGroup";
import { Card } from "@/shared/components/primitives/Card";
import { SEASON_STATS } from "@/shared/constants/seasonStats";
import type { PlayerSeasonStats } from "@/shared/types/PlayerSeasonStats";
import { createStatFormat } from "@/shared/utils/statFormat";

interface PerGameStatsPanelProps {
  /** A season aggregate. A team's season stats are a superset of this. */
  readonly stats: PlayerSeasonStats;
}

/**
 * A season per-game panel: games played, then the seven per-game
 * averages, as one strip of numbers under abbreviated labels. Each
 * abbreviation carries its full label as its title.
 *
 * Shared verbatim by player detail and team detail — both
 * consume the same aggregate shape, so there is one panel, one field list and
 * one heading rather than a copy per feature. The fields come from
 * `SEASON_STATS`, which the player comparison reads too.
 *
 * **The averages arrive precomputed and zero-guarded from the backend**, which
 * divides by `gamesPlayed || 1`. Nothing is divided here, so a player or team
 * with no games renders `0.0` (`0,0` in French) rather than `NaN`.
 */
export function PerGameStatsPanel({ stats }: PerGameStatsPanelProps) {
  const tCommon = useTranslations("common");
  const statFormat = createStatFormat(useFormatter());

  return (
    <Section title={tCommon("stats.seasonStatsTitle")}>
      <Card padding="none">
        <StatGroup
          columns={{ base: 4, lg: 8 }}
          stats={SEASON_STATS.map((field) => ({
            label: tCommon(`stats.${field.abbr}`),
            fullLabel: tCommon(`stats.${field.key}`),
            value: field.average
              ? statFormat.perGame(stats[field.key])
              : String(stats[field.key]),
          }))}
        />
      </Card>
    </Section>
  );
}
