// apps/backend/common/constants/roles.ts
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
} as const;

export type Role = (typeof Role)[keyof typeof Role];
