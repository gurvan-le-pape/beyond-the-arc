// src/frontend/features/matches/types/MatchFilters.ts

import type { Category } from "@/shared/constants/categories";
import type { CompetitionLevel } from "@/shared/constants/competition-levels";
import type { Gender } from "@/shared/constants/genders";

export interface MatchFilters {
  search?: string;
  date?: string;
  category?: Category;
  gender?: Gender;
  level?: CompetitionLevel;
  division?: number;
  committeeId?: number;
  leagueId?: number;
  poolId?: number;
  matchday?: number;
  page?: number;
  limit?: number;
}
