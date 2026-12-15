// apps/frontend/shared/constants/seasonStats.ts
import type { PlayerSeasonStats } from "@/shared/types/PlayerSeasonStats";

/**
 * The season line shown for a player or team: games played, then seven
 * per-game averages. `key` is the field and its full label
 * (`common.stats.<key>`); `abbr` is the short label under `common.stats`.
 * `lowerIsBetter` marks the averages where less wins a comparison.
 */
export const SEASON_STATS = [
  { key: "gamesPlayed", abbr: "gamesPlayedShort", average: false },
  { key: "pointsPerGame", abbr: "points.abbr", average: true },
  { key: "reboundsPerGame", abbr: "rebounds.abbr", average: true },
  { key: "assistsPerGame", abbr: "assists.abbr", average: true },
  { key: "stealsPerGame", abbr: "steals.abbr", average: true },
  { key: "blocksPerGame", abbr: "blocks.abbr", average: true },
  {
    key: "turnoversPerGame",
    abbr: "turnovers.abbr",
    average: true,
    lowerIsBetter: true,
  },
  {
    key: "foulsPerGame",
    abbr: "fouls.abbr",
    average: true,
    lowerIsBetter: true,
  },
] as const satisfies readonly {
  key: keyof PlayerSeasonStats;
  abbr: string;
  average: boolean;
  lowerIsBetter?: boolean;
}[];
