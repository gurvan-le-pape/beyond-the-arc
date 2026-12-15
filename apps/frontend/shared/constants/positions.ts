// apps/frontend/shared/constants/positions.ts
import type { components } from "@/shared/types/api.generated";

/** The contract's `PlayerWithTeamDto.position`. */
export type Position = components["schemas"]["PlayerWithTeamDto"]["position"];

export const Position = {
  PG: "PG", // Point Guard
  SG: "SG", // Shooting Guard
  SF: "SF", // Small Forward
  PF: "PF", // Power Forward
  C: "C", // Center
} as const satisfies Record<string, Position>;
