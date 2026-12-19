// apps/frontend/features/competitions/standings/types/LiveStandingRow.ts
import type { components } from "@/shared/types/api.generated";

/**
 * A team's row in its pool's table as it stands, live matches counted at their
 * current score, with its official rank and whether it is playing. Generated
 * from the backend OpenAPI document.
 */
export type LiveStandingRow = components["schemas"]["LiveStandingRowDto"];
