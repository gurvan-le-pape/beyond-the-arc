// apps/frontend/features/competitions/standings/types/StandingRow.ts
import type { components } from "@/shared/types/api.generated";

/**
 * A team's row in its pool's standings, generated from the backend OpenAPI
 * document.
 * Regenerate with `npm run typegen` after backend DTO changes —
 * CI fails when docs/openapi.json and api.generated.ts drift.
 */
export type StandingRow = components["schemas"]["StandingRowDto"];
