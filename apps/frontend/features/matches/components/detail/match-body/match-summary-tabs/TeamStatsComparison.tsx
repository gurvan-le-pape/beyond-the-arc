// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/TeamStatsComparison.tsx
import { useTranslations } from "next-intl";

import type { MatchTeamStats } from "@/features/matches/types/MatchTeamStats";
import { Section } from "@/shared/components/blocks/Section";
import { DualStatComparison } from "@/shared/components/blocks/stat-comparison";

/**
 * The rows, in order: the stat, its label in `common`, and whether fewer is
 * better.
 */
const CATEGORIES = [
  { key: "fieldGoals", label: "stats.fieldGoals" },
  { key: "threePointers", label: "stats.threePointers" },
  { key: "freeThrows", label: "stats.freeThrows.full" },
  { key: "reboundsTotal", label: "stats.reboundsTotal" },
  { key: "reboundsOffensive", label: "stats.reboundsOffensive" },
  { key: "reboundsDefensive", label: "stats.reboundsDefensive" },
  { key: "assists", label: "stats.assists.full" },
  { key: "blocks", label: "stats.blocks.full" },
  { key: "steals", label: "stats.steals.full" },
  { key: "turnovers", label: "stats.turnovers.full", lowerIsBetter: true },
  { key: "pointsInPaint", label: "stats.pointsInPaint" },
  { key: "fouls", label: "stats.fouls.full", lowerIsBetter: true },
] as const satisfies readonly {
  key: keyof MatchTeamStats;
  label: string;
  lowerIsBetter?: boolean;
}[];

/** The made/attempted rows, each compared on its percentage. */
const PERCENTAGE_MAP = {
  fieldGoals: "fieldGoalPercentage",
  threePointers: "threePointPercentage",
  freeThrows: "freeThrowPercentage",
} as const satisfies Partial<
  Record<keyof MatchTeamStats, keyof MatchTeamStats>
>;

interface TeamStatsComparisonProps {
  readonly homeStats: MatchTeamStats;
  readonly awayStats: MatchTeamStats;
}

/**
 * The two teams' stat lines side by side, one row per entry of `CATEGORIES`.
 *
 * Field goals, three-pointers and free throws show made/attempted with the
 * percentage beside it, and the two teams are compared on that percentage
 * (`PERCENTAGE_MAP`); every other row compares raw totals.
 */
export function TeamStatsComparison({
  homeStats,
  awayStats,
}: TeamStatsComparisonProps) {
  const tMatches = useTranslations("matches");
  const tCommon = useTranslations("common");

  return (
    <Section>
      <DualStatComparison
        sideA={homeStats}
        sideB={awayStats}
        labelA={tMatches("playerMatchStats.home")}
        labelB={tMatches("playerMatchStats.away")}
        config={CATEGORIES.map((category) => ({
          ...category,
          label: tCommon(category.label),
        }))}
        percentageMap={PERCENTAGE_MAP}
      />
    </Section>
  );
}
