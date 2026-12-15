// apps/frontend/features/organizations/leagues/types/League.ts
import type { components } from "@/shared/types/api.generated";

/**
 * League entity, generated from the backend OpenAPI document.
 * Regenerate with `npm run typegen` after backend DTO changes —
 * CI fails when docs/openapi.json and api.generated.ts drift.
 */
export type League = components["schemas"]["LeagueResponseDto"];
