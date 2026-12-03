// src/frontend/features/players/types/PlayerMatchHistory.ts
import type { components } from "@/shared/types/api.generated";

/**
 * Generated from the backend OpenAPI document. Regenerate with
 * `npm run typegen` after backend DTO changes — CI fails when
 * docs/openapi.json and api.generated.ts drift.
 */
export type PlayerMatchHistory = components["schemas"]["PlayerMatchHistoryDto"];

/** The full `/players/:id/matches` response: the match list. */
export type PlayerMatchHistoryResponse =
  components["schemas"]["PlayerMatchHistoryResponseDto"];
