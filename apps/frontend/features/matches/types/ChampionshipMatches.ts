// apps/frontend/features/matches/types/ChampionshipMatches.ts
import type { components } from "@/shared/types/api.generated";

/**
 * One championship's matches of a competition day, as `/matches/by-championship`
 * pages them. Generated from the backend OpenAPI document.
 */
export type ChampionshipMatches =
  components["schemas"]["ChampionshipMatchesDto"];
