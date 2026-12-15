// apps/frontend/shared/constants/eventCategories.ts
export const EventCategory = {
  OTHER: "other",
  MADE: "made",
  MISS: "miss",
  DEFENSIVE: "defensive",
  FOUL: "foul",
  TURNOVER: "turnover",
  REBOUND: "rebound",
  GAME: "game",
  SUBSTITUTION: "substitution",
  INBOUND: "inbound",
} as const;

export const EVENT_CATEGORY_LIST = Object.values(EventCategory);
export type EventCategory = (typeof EventCategory)[keyof typeof EventCategory];
