// apps/frontend/features/competitions/championships/utils/resolvePoolId.ts
import type { ChampionshipPool } from "../types/Championship";

/**
 * The selected pool for a request: the one named by the `pool` query param
 * when it matches, otherwise the first pool.
 *
 * @param pools - the championship's pools; must be non-empty, as the fallback is the first
 * @param poolParam - the raw `?pool=` value, if any
 * @returns the matching pool's id, or the first pool's — an unknown or absent param never yields nothing
 * @throws Error if the championship has no pool
 */
export function resolvePoolId(
  pools: ChampionshipPool[],
  poolParam: string | undefined,
): number {
  const [first] = pools;
  if (!first) throw new Error("A championship has at least one pool.");
  if (!poolParam) return first.id;

  return pools.find((p) => p.id === Number(poolParam))?.id ?? first.id;
}
