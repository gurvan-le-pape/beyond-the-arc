// apps/frontend/features/teams/components/detail/team-roster/index.tsx
"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import type { TeamPlayerRef } from "@/features/teams/types/TeamDetail";
import { Section } from "@/shared/components/blocks/Section";
import { Badge } from "@/shared/components/primitives/Badge";
import {
  DataTable,
  type TableColumn,
} from "@/shared/components/table/DataTable";
import { positionVariant } from "@/shared/utils/positionVariant";
import { createStatFormat } from "@/shared/utils/statFormat";

import type { SortConfig, SortKey } from "./types";

/** The value each sortable column orders by. */
const SORT_VALUE: Record<SortKey, (player: TeamPlayerRef) => number | string> =
  {
    number: (player) => player.number,
    name: (player) => player.name,
    ppg: (player) => player.seasonStats.pointsPerGame,
    rpg: (player) => player.seasonStats.reboundsPerGame,
    apg: (player) => player.seasonStats.assistsPerGame,
  };

function compareValues(a: number | string, b: number | string): number {
  return typeof a === "string" && typeof b === "string"
    ? a.localeCompare(b)
    : Number(a) - Number(b);
}

interface TeamRosterProps {
  readonly players: TeamPlayerRef[];
}

/**
 * The team's players as a table, sortable by number, name, or a per-game stat
 * from the column headings. Each row links to the player.
 *
 * **Sorting is client-side over the whole roster** — there is no pagination and
 * no server round trip, so the list is expected to stay small. The input array
 * is copied before sorting, so the `players` prop is never reordered underneath
 * its owner.
 *
 * **The first click on any column sorts descending**, including on `number`.
 * Only clicking an already-descending column flips it back to ascending; the
 * initial render is ascending by number.
 */
export function TeamRoster({ players }: TeamRosterProps) {
  const tTeams = useTranslations("teams");
  const tCommon = useTranslations("common");
  const { perGame } = createStatFormat(useFormatter());

  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: "number",
    direction: "asc",
  });

  const handleSort = (key: SortKey) => {
    setSortConfig((current) => ({
      key,
      direction:
        current.key === key && current.direction === "desc" ? "asc" : "desc",
    }));
  };

  const sortedPlayers = useMemo(() => {
    const value = SORT_VALUE[sortConfig.key];
    const dir = sortConfig.direction === "asc" ? 1 : -1;
    return [...players].sort((a, b) => compareValues(value(a), value(b)) * dir);
  }, [players, sortConfig]);

  const ariaSort = (key: SortKey) => {
    if (sortConfig.key !== key) return "none";
    return sortConfig.direction === "asc" ? "ascending" : "descending";
  };

  const sortable = (
    key: SortKey,
  ): Pick<TableColumn<TeamPlayerRef>, "sort" | "onSort"> => ({
    sort: ariaSort(key),
    onSort: () => handleSort(key),
  });

  const columns: TableColumn<TeamPlayerRef>[] = [
    {
      key: "number",
      header: tTeams("teamDetail.numberShort"),
      ...sortable("number"),
      numeric: true,
      align: "left",
      width: "icon",
      render: (player) => player.number,
    },
    {
      key: "name",
      header: tTeams("teamDetail.player"),
      ...sortable("name"),
      emphasis: true,
      render: (player) => player.name,
    },
    {
      key: "position",
      from: "sm",
      // The badges say what the column is, so the name is for screen
      // readers only: an empty header cell leaves the column unnamed.
      header: <span className="sr-only">{tTeams("teamDetail.position")}</span>,
      render: (player) => (
        <Badge variant={positionVariant(player.position)} size="sm">
          {tCommon(`positions.${player.position}`)}
        </Badge>
      ),
    },
    {
      key: "gamesPlayed",
      from: "sm",
      header: tCommon("stats.gamesPlayedShort"),
      tooltip: tCommon("stats.gamesPlayed"),
      numeric: true,
      render: (player) => player.seasonStats.gamesPlayed,
    },
    {
      key: "ppg",
      header: tCommon("stats.points.abbr"),
      tooltip: tCommon("stats.pointsPerGame"),
      ...sortable("ppg"),
      numeric: true,
      render: (player) => perGame(player.seasonStats.pointsPerGame),
    },
    {
      key: "rpg",
      header: tCommon("stats.rebounds.abbr"),
      tooltip: tCommon("stats.reboundsPerGame"),
      ...sortable("rpg"),
      numeric: true,
      render: (player) => perGame(player.seasonStats.reboundsPerGame),
    },
    {
      key: "apg",
      header: tCommon("stats.assists.abbr"),
      tooltip: tCommon("stats.assistsPerGame"),
      ...sortable("apg"),
      numeric: true,
      render: (player) => perGame(player.seasonStats.assistsPerGame),
    },
  ];

  return (
    <Section title={tTeams("teamDetail.rosterTitle")}>
      <DataTable
        columns={columns}
        rows={sortedPlayers}
        getRowKey={(player) => player.id}
        getRowHref={(player) => `/players/${player.id}`}
        getRowLabel={(player) => player.name}
        emptyMessage={tTeams("teamDetail.noPlayers")}
      />
    </Section>
  );
}
