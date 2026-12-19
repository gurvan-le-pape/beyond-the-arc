// apps/backend/common/utils/competition-order.ts
import { Category, CompetitionLevel } from "@common/constants";

const LEVEL_ORDER: readonly string[] = [
  CompetitionLevel.NATIONAL,
  CompetitionLevel.REGIONAL,
  CompetitionLevel.DEPARTMENTAL,
];
const CATEGORY_ORDER: readonly string[] = [
  Category.SENIORS,
  Category.U21,
  Category.U18,
  Category.U15,
  Category.U13,
  Category.U11,
];

/** Position of `value` in `order`, with unknown values after every known one. */
const rankIn = (order: readonly string[], value: string): number => {
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
};

/** What a competition is ordered by, and the id that breaks the last tie. */
export interface CompetitionRanked {
  readonly id: number;
  readonly level: string;
  readonly category: string;
  readonly division: number;
}

/**
 * Orders competitions most prominent first: level (national, regional,
 * departmental), then category (seniors, then the oldest youth first), then
 * division (lower first), then id. Same data, same order.
 *
 * Levels and categories are strings with no database order, so the sort
 * happens here rather than in SQL.
 *
 * @param a - a competition, or a pool carrying its championship's fields
 * @param b - another
 * @returns negative when `a` comes first, as `Array.prototype.sort` expects
 */
export function byProminence(
  a: CompetitionRanked,
  b: CompetitionRanked,
): number {
  return (
    rankIn(LEVEL_ORDER, a.level) - rankIn(LEVEL_ORDER, b.level) ||
    rankIn(CATEGORY_ORDER, a.category) - rankIn(CATEGORY_ORDER, b.category) ||
    a.division - b.division ||
    a.id - b.id
  );
}
