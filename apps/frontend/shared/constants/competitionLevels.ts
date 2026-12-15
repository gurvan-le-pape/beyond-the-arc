// apps/frontend/shared/constants/competitionLevels.ts
import type { components } from "@/shared/types/api.generated";

/** The contract's `ChampionshipRefDto.level`. */
export type CompetitionLevel =
  components["schemas"]["ChampionshipRefDto"]["level"];

export const CompetitionLevel = {
  DEPARTMENTAL: "departmental",
  REGIONAL: "regional",
  NATIONAL: "national",
} as const satisfies Record<string, CompetitionLevel>;

export const COMPETITION_LEVEL_LIST = Object.values(CompetitionLevel);
