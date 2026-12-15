// apps/frontend/shared/types/PlayerSeasonStats.ts
import type { components } from "@/shared/types/api.generated";

/**
 * A player's season totals and per-game averages, as the player and team
 * details send them (a team's season stats are a superset).
 */
export type PlayerSeasonStats = components["schemas"]["PlayerSeasonStatsDto"];
