// src/frontend/features/teams/types/TeamFilters.ts

import type { Category } from "@/shared/constants/categories";
import type { CompetitionLevel } from "@/shared/constants/competition-levels";
import type { Gender } from "@/shared/constants/genders";

export interface TeamFilters {
  search?: string;
  clubId?: number;
  number?: number;
  category?: Category;
  gender?: Gender;
  level?: CompetitionLevel;
  committeeId?: number;
  leagueId?: number;
  division?: number;
  poolId?: number;
  page?: number;
  limit?: number;
}
