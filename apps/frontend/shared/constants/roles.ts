// apps/frontend/shared/constants/roles.ts
import type { components } from "@/shared/types/api.generated";

/** The contract's `MatchEventPlayerDto.role`. */
export type Role = components["schemas"]["MatchEventPlayerDto"]["role"];

export const Role = {
  SHOOTER: "shooter",
  FOULER: "fouler",
  STEALER: "stealer",
  VICTIM: "victim",
  REBOUNDER: "rebounder",
  ASSISTER: "assister",
  BLOCKER: "blocker",
  BLOCKED: "blocked",
  WINNER: "winner",
  EXITING_PLAYER: "exiting_player",
  ENTERING_PLAYER: "entering_player",
} as const satisfies Record<string, Role>;

export const ROLE_LIST = Object.values(Role);
