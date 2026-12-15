// apps/frontend/features/matches/constants/quarter.ts
import { REGULATION_PERIODS } from "@/features/matches/utils/periods";

/**
 * The timeline's period filter: a regulation quarter by its number, every
 * overtime period together, or the whole match.
 */
export const Quarter = {
  /** Every overtime period together. */
  OT: "ot",
  ALL: "all",
} as const;

export type Quarter = (typeof Quarter)[keyof typeof Quarter] | `${number}`;

/** The filter's choices in the order it offers them: Q1–Q4, overtime, all. */
export const QUARTER_LIST: readonly Quarter[] = [
  ...Array.from({ length: REGULATION_PERIODS }, (_, i) => `${i + 1}` as const),
  Quarter.OT,
  Quarter.ALL,
];
