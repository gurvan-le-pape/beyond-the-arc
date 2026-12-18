// apps/frontend/shared/constants/matchStatuses.ts
import type { components } from "@/shared/types/api.generated";

/** The contract's `MatchResponseDto.status`. */
export type MatchStatus = components["schemas"]["MatchResponseDto"]["status"];

export const MatchStatus = {
  SCHEDULED: "scheduled",
  GENERATING: "generating",
  LIVE: "live",
  COMPLETED: "completed",
  FAILED: "failed",
} as const satisfies Record<string, MatchStatus>;

export const MATCH_STATUS_LIST = Object.values(MatchStatus);
