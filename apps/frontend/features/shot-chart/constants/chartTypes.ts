// apps/frontend/features/shot-chart/constants/chartTypes.ts
export const ChartType = {
  SCATTER: "scatter",
  HOTSPOTS: "hotspots",
} as const;

export const CHART_TYPE_LIST = Object.values(ChartType);
export type ChartType = (typeof CHART_TYPE_LIST)[number];
