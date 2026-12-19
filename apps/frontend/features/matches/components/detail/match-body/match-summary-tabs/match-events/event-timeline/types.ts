// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-timeline/types.ts
/**
 * Where a period stands in the match, which decides what its header gives
 * after its points: `final`, the last period of a match that is over, the
 * final score; `ended` the score at its buzzer; `running`, a period still
 * being played, nothing.
 */
export type PeriodStanding = "final" | "ended" | "running";
