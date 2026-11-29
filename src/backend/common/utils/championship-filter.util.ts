// src/backend/common/utils/championship-filter.util.ts
import type { Category, CompetitionLevel, Gender } from "@common/constants";

import { nonEmpty } from "./organization-filter.util";

/**
 * Query params selecting championships by what they are rather than by id.
 */
export interface ChampionshipScopeFilters {
  level?: CompetitionLevel;
  division?: number;
  category?: Category;
  gender?: Gender;
}

/**
 * Championship where fragment holding the filters that were provided.
 * Structurally assignable to Prisma.ChampionshipsWhereInput; callers embed it
 * through their own join path.
 *
 * @param filters - any object carrying these filters; other fields are ignored
 * @returns the fragment, or undefined when no filter was provided
 */
export function buildChampionshipWhere(
  filters: ChampionshipScopeFilters,
): ChampionshipScopeFilters | undefined {
  return nonEmpty({
    ...(filters.level ? { level: filters.level } : {}),
    ...(filters.division ? { division: filters.division } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.gender ? { gender: filters.gender } : {}),
  });
}

/**
 * Where fragment scoping teams to a pool: the pool itself when `poolId` is
 * given, since a pool fixes its championship, or else the pools of the
 * championships the other filters select.
 *
 * @returns `{ poolId }`, `{ pool: { championship } }`, or undefined when
 *   neither applies
 */
export function buildPoolScopeWhere(
  filters: ChampionshipScopeFilters & { poolId?: number },
):
  | { poolId: number }
  | { pool: { championship: ChampionshipScopeFilters } }
  | undefined {
  if (filters.poolId) return { poolId: filters.poolId };
  const championship = buildChampionshipWhere(filters);
  return championship ? { pool: { championship } } : undefined;
}
