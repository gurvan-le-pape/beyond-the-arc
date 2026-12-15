// apps/frontend/shared/constants/categories.ts
import type { components } from "@/shared/types/api.generated";

/** The contract's `TeamInfoDto.category`. */
export type Category = components["schemas"]["TeamInfoDto"]["category"];

export const Category = {
  U11: "U11",
  U13: "U13",
  U15: "U15",
  U18: "U18",
  U21: "U21",
  SENIORS: "Seniors",
} as const satisfies Record<string, Category>;

export const CATEGORY_LIST = Object.values(Category);
