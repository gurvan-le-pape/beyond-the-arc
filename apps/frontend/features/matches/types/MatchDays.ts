// apps/frontend/features/matches/types/MatchDays.ts
import type { components } from "@/shared/types/api.generated";

/**
 * The nearest competition days with a match before and after a date, as
 * `/matches/days` gives them. Generated from the backend OpenAPI document.
 */
export type MatchDays = components["schemas"]["MatchDaysResponseDto"];
