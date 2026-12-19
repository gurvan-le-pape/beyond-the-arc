// apps/frontend/features/organizations/clubs/types/LiveClubs.ts
import type { components } from "@/shared/types/api.generated";

/**
 * The clubs playing now, as `/clubs/live` gives them. Generated from the
 * backend OpenAPI document.
 */
export type LiveClubs = components["schemas"]["LiveClubsResponseDto"];
