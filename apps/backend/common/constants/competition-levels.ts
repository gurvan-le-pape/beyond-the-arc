// apps/backend/common/constants/competition-levels.ts
export const CompetitionLevel = {
  DEPARTMENTAL: "departmental",
  REGIONAL: "regional",
  NATIONAL: "national",
} as const;

export type CompetitionLevel =
  (typeof CompetitionLevel)[keyof typeof CompetitionLevel];
