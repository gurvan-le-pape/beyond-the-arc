// src/frontend/features/matches/types/EventStyle.ts
import type { LucideIcon } from "lucide-react";

import type { eventConfig } from "@/features/matches/constants/eventConfig";
import type { EventCategory } from "@/shared/constants/event-categories";

/** Every label key declared in `eventConfig`. */
export type EventLabelKey =
  (typeof eventConfig)[keyof typeof eventConfig]["labelKey"];

/**
 * Display configuration returned by getEventStyle for a single event type.
 */
export interface EventStyle {
  /** Decorative: rendered beside the event label, hidden from assistive tech. */
  icon: LucideIcon;
  color: string;
  /**
   * Message key in the `matches` namespace, absent for event types with no
   * configured label — callers fall back to the raw event type.
   */
  labelKey?: EventLabelKey;
  eventCategory: EventCategory;
  /** The points the event scores: a made shot's value, 1 for a made free throw, else 0. */
  points: 0 | 1 | 2 | 3;
}
