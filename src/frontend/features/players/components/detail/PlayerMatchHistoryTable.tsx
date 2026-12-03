// src/frontend/features/players/components/detail/PlayerMatchHistoryTable.tsx
"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { MatchHistoryTable } from "@/features/matches/components/MatchHistoryTable";
import { useMatchHistoryColumns } from "@/features/matches/hooks/useMatchHistoryColumns";
import type { TableColumn } from "@/shared/components/table/DataTable";

import type { Player } from "../../types/Player";
import type { PlayerMatchHistory } from "../../types/PlayerMatchHistory";

/**
 * Column definitions for a player's match-history table: date, opponent, then
 * the per-game stat line. On a phone the line keeps only points, so the table
 * fits the screen instead of scrolling past the other six.
 *
 * `player` is read only for its team id, which the opponent column needs to
 * tell the other side, and the venue, from this player's point of view.
 *
 * Memoised on the player and locale — the returned array is a new reference
 * only when one of those changes, which is what keeps `DataTable` from
 * re-rendering every row on an unrelated parent update.
 *
 * @param player - the player the table belongs to; supplies the team id
 * @returns column definitions, stable between renders
 */
function usePlayerMatchHistoryColumns(
  player: Player,
): TableColumn<PlayerMatchHistory>[] {
  const t = useTranslations("common");
  const matchColumns = useMatchHistoryColumns<PlayerMatchHistory>(
    player.team.id,
  );

  return useMemo<TableColumn<PlayerMatchHistory>[]>(
    () => [
      ...matchColumns,
      {
        key: "pts",
        header: t("stats.points.abbr"),
        render: (match: PlayerMatchHistory) => match.player.stats.points,
        numeric: true,
      },
      {
        key: "reb",
        from: "sm",
        header: t("stats.rebounds.abbr"),
        render: (match: PlayerMatchHistory) =>
          match.player.stats.rebounds.total,
        numeric: true,
      },
      {
        key: "ast",
        from: "sm",
        header: t("stats.assists.abbr"),
        render: (match: PlayerMatchHistory) => match.player.stats.assists,
        numeric: true,
      },
      {
        key: "stl",
        from: "sm",
        header: t("stats.steals.abbr"),
        render: (match: PlayerMatchHistory) => match.player.stats.steals,
        numeric: true,
      },
      {
        key: "blk",
        from: "sm",
        header: t("stats.blocks.abbr"),
        render: (match: PlayerMatchHistory) => match.player.stats.blocks,
        numeric: true,
      },
      {
        key: "to",
        from: "sm",
        header: t("stats.turnovers.abbr"),
        render: (match: PlayerMatchHistory) => match.player.stats.turnovers,
        numeric: true,
      },
      {
        key: "fl",
        from: "sm",
        header: t("stats.fouls.abbr"),
        render: (match: PlayerMatchHistory) => match.player.stats.fouls,
        numeric: true,
      },
    ],
    [t, matchColumns],
  );
}

interface PlayerMatchHistoryTableProps {
  readonly player: Player;
  readonly matches: PlayerMatchHistory[];
  readonly maxRows?: number;
}

/**
 * A player's recent matches with their stat line for each.
 *
 * `player` is not rendered — it configures the columns, supplying the team id
 * the opponent column needs to work out which side this player was on. The rows
 * come entirely from `matches`.
 *
 * Shows `maxRows` (5 by default) behind a show-all toggle, so passing the full
 * history is expected rather than wasteful.
 */
export function PlayerMatchHistoryTable({
  player,
  matches,
  maxRows = 5,
}: PlayerMatchHistoryTableProps) {
  const tPlayers = useTranslations("players");

  const columns = usePlayerMatchHistoryColumns(player);

  return (
    <MatchHistoryTable
      title={tPlayers("playerDetail.matchHistoryTitle")}
      matches={matches}
      columns={columns}
      maxRows={maxRows}
      density="cozy"
    />
  );
}
