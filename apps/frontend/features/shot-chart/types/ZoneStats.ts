// apps/frontend/features/shot-chart/types/ZoneStats.ts
export interface ZoneStats {
  made: number;
  missed: number;
  total: number;
  /** Made over total as a whole percent; `null` when the zone has no shots. */
  fg: number | null;
}
