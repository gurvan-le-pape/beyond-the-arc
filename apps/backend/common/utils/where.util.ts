// apps/backend/common/utils/where.util.ts
import type { Category, CompetitionLevel, Gender } from "@common/constants";

/*
 * Prisma where fragments built from query filters. Each builder spreads in
 * only the filters that were given and returns undefined when none was, so a
 * caller can embed the result through its own join path without making
 * Prisma join a relation for nothing.
 */

/**
 * Query params scoping a resource to an organization (committee/league).
 */
export interface OrganizationScopeFilters {
  committeeId?: number;
  leagueId?: number;
}

/**
 * Club-scoped where fragment shared by every organization-filtered endpoint.
 * Structurally assignable to Prisma.ClubsWhereInput; callers embed it via
 * their own join path (clubs directly, teams `{ club }`, players
 * `{ team: { club } }`, matches home/away team).
 *
 * Every provided filter applies — committeeId and leagueId combine as AND,
 * and neither is gated on a `level` param.
 */
export function buildClubOrganizationWhere(
  filters: OrganizationScopeFilters = {},
): { committeeId?: number; committee?: { leagueId: number } } | undefined {
  return nonEmpty({
    ...(filters.committeeId ? { committeeId: filters.committeeId } : {}),
    ...(filters.leagueId ? { committee: { leagueId: filters.leagueId } } : {}),
  });
}

/**
 * Combines where fragments with AND semantics only. Undefined and empty
 * fragments are dropped; a single fragment is returned as-is; multiple
 * fragments become `{ AND: [...] }`. Never assigns to a shared OR key, so
 * two OR-groups can't clobber each other.
 */
export function andWhere<W extends object>(
  ...fragments: (W | undefined)[]
): W | undefined {
  const present = fragments.filter(
    (fragment): fragment is W =>
      fragment !== undefined && Object.keys(fragment).length > 0,
  );

  if (present.length === 0) return undefined;
  if (present.length === 1) return present[0];
  return { AND: present } as unknown as W;
}

/**
 * `where` itself, or undefined when it names no filter. A relation filter is
 * attached only when one of its filters was given: `{ club: {} }` would still
 * make Prisma join the relation.
 */
export function nonEmpty<W extends object>(where: W): W | undefined {
  return Object.keys(where).length > 0 ? where : undefined;
}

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
