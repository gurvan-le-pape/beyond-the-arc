// apps/frontend/shared/components/blocks/stat-comparison/types.ts
export type StatValue = string | number | null | undefined;

export interface Stats {
  [key: string]: StatValue;
}

export interface StatConfig {
  key: string;
  label: string;
  /**
   * How a numeric value reads. Defaults to the locale's plain number; pass
   * `perGame` from `createStatFormat` for an average.
   */
  format?: (value: number) => string;
  /** When true, lower values win. Defaults to false (higher wins). */
  lowerIsBetter?: boolean;
}

export interface StatComparisonProps {
  readonly sideA: Stats;
  readonly sideB: Stats;
  readonly labelA: string;
  readonly labelB: string;
  readonly config: StatConfig[];
}
