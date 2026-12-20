// apps/frontend/features/matches/components/list/matches-section/match-row/QuarterScoresTable.tsx
import { useTranslations } from "next-intl";

import { usePeriodLabel } from "@/features/matches/hooks/usePeriodLabel";
import type { Match } from "@/features/matches/types/Match";
import { matchupSide } from "@/features/matches/utils/matchupSide";
import { REGULATION_PERIODS } from "@/features/matches/utils/periods";
import {
  DataTable,
  type TableColumn,
} from "@/shared/components/table/DataTable";

/** One team's line in the quarter-by-quarter box score. */
interface TeamScoreRow {
  side: "home" | "away";
  label: string;
  quarters: number[];
  /** Null until the match has a recorded final score. */
  total: number | null;
}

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
  return Array.from({ length: REGULATION_PERIODS + 1 }, (_, column) =>
    periodScores
      .filter(
        (score) =>
          Math.min(score.period, REGULATION_PERIODS + 1) - 1 === column,
      )
      .reduce((total, score) => total + score[side], 0),
  );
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
  const tCommon = useTranslations("common");
  const tMatches = useTranslations("matches");
  const periodLabel = usePeriodLabel();

  const home = matchupSide(match.homeTeam, match.homeTeamScore);
  const away = matchupSide(match.awayTeam, match.awayTeamScore);
  const rows: TeamScoreRow[] = [
    {
      side: "home",
      label: home.teamName,
      quarters: quarterColumns(match.periodScores, "home"),
      total: home.score,
    },
    {
      side: "away",
      label: away.teamName,
      quarters: quarterColumns(match.periodScores, "away"),
      total: away.score,
    },
  ];

  // Column indexes: Q1–Q4, then all overtime when the match went to OT.
  const quarterIndexes = Array.from(
    { length: match.overtime ? REGULATION_PERIODS + 1 : REGULATION_PERIODS },
    (_, index) => index,
  );

  const columns: TableColumn<TeamScoreRow>[] = [
    {
      key: "team",
      header: tMatches("quarterScores.teamHeader"),
      align: "left",
      render: (row) => row.label,
    },
    ...quarterIndexes.map<TableColumn<TeamScoreRow>>((index) => ({
      key: `q${index}`,
      header:
        index === REGULATION_PERIODS
          ? tMatches("overtimeShort")
          : periodLabel.short(index + 1),
      numeric: true,
      render: (row) => row.quarters[index],
    })),
    {
      key: "total",
      header: tMatches("quarterScores.totalHeader"),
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
