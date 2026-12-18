// apps/frontend/features/matches/constants/eventConfig.ts
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRightToLine,
  ArrowUpRight,
  CircleCheck,
  CircleX,
  Flag,
  Footprints,
  Forward,
  Hand,
  HandGrab,
  Hourglass,
  type LucideIcon,
  OctagonAlert,
  Pause,
  ShieldBan,
  Timer,
  TriangleAlert,
} from "lucide-react";

import { EventCategory } from "@/shared/constants/eventCategories";
import type { EventType } from "@/shared/constants/eventTypes";

// Event type configurations: icon, i18n label key, category, and the points
// the event puts on the board (0 for anything but a made shot or free throw). Icons are
// Lucide components, like every other icon in the app; one per kind of action,
// not per shot type, since the label beside it already names the shot.
//
// Keyed by every EventType, the API's own union: an event type the backend adds
// fails the frontend's typecheck until it has an entry here, instead of rendering
// with getEventStyle's generic fallback.
// Colour is NOT here — it is a property of the category, resolved through
// EVENT_CATEGORY_COLOR in eventColors.ts.
export const eventConfig = {
  // Scoring Events
  made_layup: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.made_layup",
    eventCategory: EventCategory.MADE,
    points: 2,
  },
  made_dunk: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.made_dunk",
    eventCategory: EventCategory.MADE,
    points: 2,
  },
  made_fadeaway: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.made_fadeaway",
    eventCategory: EventCategory.MADE,
    points: 2,
  },
  made_pull_up_jump_shot: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.made_pull_up_jump_shot",
    eventCategory: EventCategory.MADE,
    points: 2,
  },
  made_catch_and_shoot_three: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.made_catch_and_shoot_three",
    eventCategory: EventCategory.MADE,
    points: 3,
  },
  made_step_back_three: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.made_step_back_three",
    eventCategory: EventCategory.MADE,
    points: 3,
  },
  free_throw_made: {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.free_throw_made",
    eventCategory: EventCategory.MADE,
    points: 1,
  },

  // Missed Shots
  missed_layup: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.missed_layup",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  missed_dunk: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.missed_dunk",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  missed_fadeaway: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.missed_fadeaway",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  missed_pull_up_jump_shot: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.missed_pull_up_jump_shot",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  missed_catch_and_shoot_three: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.missed_catch_and_shoot_three",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  missed_step_back_three: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.missed_step_back_three",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  free_throw_missed: {
    icon: CircleX,
    labelKey: "matchEvents.eventLabels.free_throw_missed",
    eventCategory: EventCategory.MISS,
    points: 0,
  },
  blocked_shot: {
    icon: ShieldBan,
    labelKey: "matchEvents.eventLabels.blocked_shot",
    eventCategory: EventCategory.DEFENSIVE,
    points: 0,
  },

  // Fouls
  blocking_foul: {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.blocking_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  pushing_foul: {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.pushing_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  reaching_foul: {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.reaching_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  charging_foul: {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.charging_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  illegal_screen: {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.illegal_screen",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  technical_foul: {
    icon: OctagonAlert,
    labelKey: "matchEvents.eventLabels.technical_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  offensive_foul: {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.offensive_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },

  // Shooting Fouls
  "3_point_shooting_foul": {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.three_point_shooting_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  "2_point_ext_shooting_foul": {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.two_point_ext_shooting_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  "2_point_int_shooting_foul": {
    icon: TriangleAlert,
    labelKey: "matchEvents.eventLabels.two_point_int_shooting_foul",
    eventCategory: EventCategory.FOUL,
    points: 0,
  },
  "3_point_and_1": {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.three_point_and_one",
    eventCategory: EventCategory.MADE,
    points: 3,
  },
  "2_point_ext_and_1": {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.two_point_ext_and_one",
    eventCategory: EventCategory.MADE,
    points: 2,
  },
  "2_point_int_and_1": {
    icon: CircleCheck,
    labelKey: "matchEvents.eventLabels.two_point_int_and_one",
    eventCategory: EventCategory.MADE,
    points: 2,
  },

  // Turnovers
  traveling: {
    icon: Footprints,
    labelKey: "matchEvents.eventLabels.traveling",
    eventCategory: EventCategory.TURNOVER,
    points: 0,
  },
  carrying: {
    icon: Hand,
    labelKey: "matchEvents.eventLabels.carrying",
    eventCategory: EventCategory.TURNOVER,
    points: 0,
  },
  double_dribble: {
    icon: Hand,
    labelKey: "matchEvents.eventLabels.double_dribble",
    eventCategory: EventCategory.TURNOVER,
    points: 0,
  },
  bad_pass: {
    icon: Forward,
    labelKey: "matchEvents.eventLabels.bad_pass",
    eventCategory: EventCategory.TURNOVER,
    points: 0,
  },
  steal: {
    icon: HandGrab,
    labelKey: "matchEvents.eventLabels.steal",
    eventCategory: EventCategory.DEFENSIVE,
    points: 0,
  },
  shot_clock_violation: {
    icon: Timer,
    labelKey: "matchEvents.eventLabels.shot_clock_violation",
    eventCategory: EventCategory.TURNOVER,
    points: 0,
  },

  // Rebounds
  offensive_rebound: {
    icon: ArrowUpRight,
    labelKey: "matchEvents.eventLabels.offensive_rebound",
    eventCategory: EventCategory.REBOUND,
    points: 0,
  },
  defensive_rebound: {
    icon: ArrowDownRight,
    labelKey: "matchEvents.eventLabels.defensive_rebound",
    eventCategory: EventCategory.REBOUND,
    points: 0,
  },

  // Game Events
  tip_off: {
    icon: Flag,
    labelKey: "matchEvents.eventLabels.tip_off",
    eventCategory: EventCategory.GAME,
    points: 0,
  },
  quarter_end: {
    icon: Pause,
    labelKey: "matchEvents.eventLabels.quarter_end",
    eventCategory: EventCategory.GAME,
    points: 0,
  },
  timeout: {
    icon: Hourglass,
    labelKey: "matchEvents.eventLabels.timeout",
    eventCategory: EventCategory.GAME,
    points: 0,
  },
  inbound: {
    icon: ArrowRightToLine,
    labelKey: "matchEvents.eventLabels.inbound",
    eventCategory: EventCategory.INBOUND,
    points: 0,
  },

  // Substitution
  substitution: {
    icon: ArrowLeftRight,
    labelKey: "matchEvents.eventLabels.substitution",
    eventCategory: EventCategory.SUBSTITUTION,
    points: 0,
  },
} as const satisfies Record<
  EventType,
  {
    icon: LucideIcon;
    labelKey: string;
    eventCategory: EventCategory;
    points: 0 | 1 | 2 | 3;
  }
>;
