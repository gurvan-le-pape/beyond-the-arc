// apps/frontend/features/competitions/standings/api/standings.service.ts
import { request, ServerRevalidate } from "@/shared/api/request";

import type { StandingRow } from "../types/StandingRow";

/**
 * A pool's standings, `/pools/:id/standings`. Rendered on the server
 * only — the pool switch is a `?pool=` navigation, not a query. Failures throw
 * an `ApiError`; see `request`.
 */
export const standingsService = {
  /**
   * Standings for a pool, already ranked by the backend.
   *
   * @example
   * const standings = await standingsService.getByPoolId(1);
   *
   * @param poolId - the pool whose standings to fetch
   * @returns the standings rows, which move as the scheduler plays matches
   */
  getByPoolId(poolId: number): Promise<StandingRow[]> {
    return request(`/pools/${poolId}/standings`, {
      revalidate: ServerRevalidate.LIVE,
    });
  },
};
