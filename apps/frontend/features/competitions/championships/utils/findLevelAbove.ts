// apps/frontend/features/competitions/championships/utils/findLevelAbove.ts
import type { Championship } from "@/features/competitions/championships/types/Championship";

/**
 * The championship one level up from a departmental one: among the league's
 * regional championships in the same category and gender, the highest-numbered
 * (bottom) division, the one a departmental champion moves up into.
 *
 * @param regionals - the league's regional championships, already scoped to the category and gender
 * @returns that division's championship, or `undefined` when there is none
 */
export function findLevelAbove(
  regionals: Championship[],
): Championship | undefined {
  return regionals.reduce<Championship | undefined>(
    (bottom, candidate) =>
      !bottom || candidate.division > bottom.division ? candidate : bottom,
    undefined,
  );
}
