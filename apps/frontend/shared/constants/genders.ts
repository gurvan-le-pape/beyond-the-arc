// apps/frontend/shared/constants/genders.ts
import type { components } from "@/shared/types/api.generated";

/** The contract's `TeamInfoDto.gender`. */
export type Gender = components["schemas"]["TeamInfoDto"]["gender"];

export const Gender = {
  MALE: "male",
  FEMALE: "female",
} as const satisfies Record<string, Gender>;

export const GENDER_LIST = Object.values(Gender);
