// apps/frontend/shared/types/PlayerMatchStats.ts
import type { components } from "./api.generated";

/**
 * One player's box-score line in a match, generated from the backend OpenAPI
 * document. The match page's `PlayerStatsDto` is this line plus
 * `playtimeSeconds`. Regenerate with `npm run typegen` after backend DTO
 * changes — CI fails when docs/openapi.json and api.generated.ts drift.
 */
export type PlayerMatchStats = components["schemas"]["BoxScoreLineDto"];
