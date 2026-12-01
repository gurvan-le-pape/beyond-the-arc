// src/frontend/features/matches/components/list/matches-by-round/match-row/QuarterScoresTable.tsx
import { useTranslations } from "next-intl";

import type { Match } from "@/features/matches/types/Match";
import {
  DataTable,
  type TableColumn,
} from "@/shared/components/table/DataTable";
import { formatTeamName } from "@/shared/utils/teamName";

/** One team's line in the quarter-by-quarter box score. */
interface TeamScoreRow {
  side: "home" | "away";
  label: string;
  quarters: number[];
  /** Null until the match has a recorded final score. */
  total: number | null;
}

/** Regulation quarters, plus overtime when the match went to OT. */
const REGULATION_QUARTERS = [0, 1, 2, 3];

/**
 * One side's points per column: Q1–Q4, then every overtime period together.
 * A match not yet played has no periods, so each of its columns reads 0.
 *
 * @param periodScores - the match's points per period, in order
 * @param side - whose points to read
 * @returns five columns: indices 0–3 are Q1–Q4 and index 4 is all overtime
 */
function quarterColumns(
  periodScores: Match["periodScores"],
  side: TeamScoreRow["side"],
): number[] {
  const quarters = [0, 0, 0, 0, 0];
  for (const score of periodScores) {
    quarters[Math.min(score.period, 5) - 1] += score[side];
  }
  return quarters;
}

interface QuarterScoresTableProps {
  readonly match: Match;
}

/**
 * The per-quarter score table for one fixture, from the match's period
 * scores. The final column is `null` until the match has a recorded score.
 *
 * Overtime collapses into a single trailing column: every period past the
 * fourth is counted together.
 */
export function QuarterScoresTable({ match }: QuarterScoresTableProps) {
  const t = useTranslations("competitions");
  const tCommon = useTranslations("common");
  const tMatches = useTranslations("matches");

  const rows: TeamScoreRow[] = [
    {
      side: "home",
      label: formatTeamName(match.homeTeam.club.name, match.homeTeam.number),
      quarters: quarterColumns(match.periodScores, "home"),
      total: match.homeTeamScore,
    },
    {
      side: "away",
      label: formatTeamName(match.awayTeam.club.name, match.awayTeam.number),
      quarters: quarterColumns(match.periodScores, "away"),
      total: match.awayTeamScore,
    },
  ];

  const quarterIndexes = match.overtime
    ? [...REGULATION_QUARTERS, 4]
    : REGULATION_QUARTERS;

  const columns: TableColumn<TeamScoreRow>[] = [
    {
      key: "team",
      header: t("matchDetails.teamHeader"),
      align: "left",
      render: (row) => row.label,
    },
    ...quarterIndexes.map<TableColumn<TeamScoreRow>>((index) => ({
      key: `q${index}`,
      header: index === 4 ? tMatches("overtimeShort") : `Q${index + 1}`,
      numeric: true,
      render: (row) => row.quarters[index],
    })),
    {
      key: "total",
      header: t("matchDetails.totalHeader"),
      numeric: true,
      render: (row) => row.total,
      emphasis: true,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.side}
      emptyMessage={tCommon("noData")}
      density="cozy"
    />
  );
}
