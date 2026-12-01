// src/frontend/features/players/types/PlayerFilters.ts
import type { Category } from "@/shared/constants/categories";
import type { CompetitionLevel } from "@/shared/constants/competition-levels";
import type { Gender } from "@/shared/constants/genders";

export interface PlayerFilters {
  search?: string;
  clubId?: number;
  category?: Category;
  gender?: Gender;
  number?: number;
  teamNumber?: number;
  level?: CompetitionLevel;
  committeeId?: number;
  leagueId?: number;
  page?: number;
  limit?: number;
}
