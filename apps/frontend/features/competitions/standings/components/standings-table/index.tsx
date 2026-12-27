// apps/frontend/features/competitions/standings/components/standings-table/index.tsx
import { useFormatter, useTranslations } from "next-intl";

import { FormGuide } from "@/features/competitions/standings/components/FormGuide";
import type { LiveStandingRow } from "@/features/competitions/standings/types/LiveStandingRow";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import { Section } from "@/shared/components/blocks/Section";
import { RankMove } from "@/shared/components/domain/RankMove";
import { Badge } from "@/shared/components/primitives/Badge";
import {
  DataTable,
  type TableColumn,
} from "@/shared/components/table/DataTable";
import { Text } from "@/shared/components/typography/Text";
import { formatRecord } from "@/shared/utils/formatRecord";
import { formatTeamName } from "@/shared/utils/teamName";

/** An official row, or a row as it stands, with its move and whether it is playing. */
type Row = StandingRow | LiveStandingRow;

const isLive = (row: Row): row is LiveStandingRow => "officialRank" in row;

interface StandingsTableProps {
  readonly standings: Row[];
  /**
   * `full` is the pool's table, every column. `summary` is a glance at it
   * beside other content: rank, team, record, point difference and points,
   * points last.
   */
  readonly variant?: "full" | "summary";
  /** Beside the title: a link onward, such as to the full table. */
  readonly action?: React.ReactNode;
  /** A line under the table, such as how a table as it stands counts. */
  readonly note?: React.ReactNode;
}

/**
 * A pool's standings — rank, team, the season record and, in the full
 * table, recent form. Each row links to its team.
 *
 * Stays a **server component**, so the table and its columns never reach the
 * browser bundle. Controls that change what it shows, such as a pool picker,
 * belong to the page around it; marking this `"use client"` to hold one would
 * undo that.
 */
export function StandingsTable({
  standings,
  variant = "full",
  action,
  note,
}: StandingsTableProps) {
  const tCommon = useTranslations("common");
  const tMatches = useTranslations("matches");
  const tAsItStands = useTranslations("competitions.asItStands");
  const tCompetitions = useTranslations("competitions");
  const format = useFormatter();

  // Number headings are abbreviated at every width, with the full label on
  // the abbreviation, and never break at the dash in "W–L": the width goes to
  // the team names, in a table about 700px wide beside the matches. On a
  // phone, wins and losses are left out — they follow from games played and
  // points.
  const abbreviation = (abbr: string, full: string) => (
    <abbr title={full} className="no-underline whitespace-nowrap">
      {abbr}
    </abbr>
  );

  const signed = (value: number) =>
    format.number(value, { signDisplay: "exceptZero" });

  const rankColumn: TableColumn<Row> = {
    key: "rank",
    header: tCommon("table.rank"),
    numeric: true,
    render: (row) => (
      <span className="whitespace-nowrap">
        {row.rank}
        {isLive(row) && (
          <RankMove rank={row.rank} officialRank={row.officialRank} />
        )}
      </span>
    ),
    emphasis: true,
  };

  const teamColumn: TableColumn<Row> = {
    key: "team",
    header: tCommon("table.team"),
    align: "left",
    render: (row) => (
      <>
        {formatTeamName(row.clubName, row.teamNumber)}
        {isLive(row) && row.isPlaying && (
          <Badge variant="error" size="sm" className="ml-2">
            {tMatches("live")}
          </Badge>
        )}
      </>
    ),
  };

  // Points close the summary, so it emphasises them; the full table leads
  // with them after the team.
  const pointsColumn = (emphasis: boolean): TableColumn<Row> => ({
    key: "points",
    header: abbreviation(
      tCommon("stats.points.abbr"),
      tCommon("stats.points.full"),
    ),
    numeric: true,
    render: (row) => row.points,
    emphasis,
  });

  const summaryColumns: TableColumn<Row>[] = [
    rankColumn,
    teamColumn,
    {
      key: "record",
      header: abbreviation(
        tCommon("table.abbr.record"),
        tCommon("table.record"),
      ),
      numeric: true,
      render: (row) => (
        <span className="whitespace-nowrap">{formatRecord(row)}</span>
      ),
    },
    {
      key: "pointDifference",
      header: abbreviation(
        tCommon("table.abbr.pointDifference"),
        tCommon("table.pointDifference"),
      ),
      numeric: true,
      render: (row) => signed(row.pointDifference),
    },
    pointsColumn(true),
  ];

  const fullColumns: TableColumn<Row>[] = [
    rankColumn,
    teamColumn,
    pointsColumn(false),
    {
      key: "gamesPlayed",
      header: abbreviation(
        tCommon("table.abbr.gamesPlayed"),
        tCommon("stats.gamesPlayed"),
      ),
      numeric: true,
      render: (row) => row.gamesPlayed,
    },
    {
      key: "gamesWon",
      header: abbreviation(
        tCommon("table.abbr.gamesWon"),
        tCommon("table.gamesWon"),
      ),
      from: "sm",
      numeric: true,
      render: (row) => row.gamesWon,
    },
    {
      key: "gamesLost",
      header: abbreviation(
        tCommon("table.abbr.gamesLost"),
        tCommon("table.gamesLost"),
      ),
      from: "sm",
      numeric: true,
      render: (row) => row.gamesLost,
    },
    {
      key: "gamesForfeited",
      header: abbreviation(
        tCommon("table.abbr.gamesForfeited"),
        tCommon("table.gamesForfeited"),
      ),
      from: "sm",
      numeric: true,
      render: (row) => row.gamesForfeited,
    },
    {
      key: "pointDifference",
      header: abbreviation(
        tCommon("table.abbr.pointDifference"),
        tCommon("table.pointDifference"),
      ),
      numeric: true,
      render: (row) => signed(row.pointDifference),
    },
    {
      key: "form",
      header: tCompetitions("form.title"),
      tooltip: tCompetitions("form.description"),
      from: "sm",
      align: "left",
      width: "fit",
      render: (row) => <FormGuide games={row.form} />,
    },
  ];

  return (
    <Section title={tCompetitions("standingsTitle")} action={action}>
      <DataTable
        columns={variant === "summary" ? summaryColumns : fullColumns}
        rows={standings}
        getRowKey={(row) => row.teamId}
        getRowHref={(row) => `/teams/${row.teamId}`}
        getRowLabel={(row) => {
          // The rank cell is the row's link, named by this label, so a move
          // is said here: a screen reader would not reach the arrow.
          const name = formatTeamName(row.clubName, row.teamNumber);
          if (!isLive(row) || row.rank === row.officialRank) return name;
          const move = row.rank < row.officialRank ? "rankUp" : "rankDown";
          return `${name}, ${tAsItStands(move, { rank: row.officialRank })}`;
        }}
        density="cozy"
        emptyMessage={tCompetitions("standingsEmpty")}
      />
      {note && (
        <Text variant="caption" as="p" className="mt-2">
          {note}
        </Text>
      )}
    </Section>
  );
}
