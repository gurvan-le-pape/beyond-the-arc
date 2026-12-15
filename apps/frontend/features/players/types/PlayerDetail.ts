// apps/frontend/features/players/types/PlayerDetail.ts
import type { components } from "@/shared/types/api.generated";

/**
 * A player with their season stats, as `/players/:id` sends it. Generated
 * from the backend OpenAPI document. Regenerate with `npm run typegen` after
 * backend DTO changes — CI fails when docs/openapi.json and api.generated.ts
 * drift.
 */
export type PlayerDetail = components["schemas"]["PlayerDetailResponseDto"];
