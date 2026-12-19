// apps/frontend/features/matches/utils/periodScoresFromEvents.ts
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";

import { getEventStyle, getTeamIdFromEvent } from "./eventHelpers";

/**
 * Each period's points, added up from the events: what the box score gives a
 * completed match, for a match still being played, which has no box score
 * until the final whistle.
 *
 * A period appears once it has an event, so an overtime appears the moment
 * its first event does.
 *
 * @param events - the match's events, in order
 * @param homeTeamId - the home side's team id
 * @param awayTeamId - the away side's team id
 * @returns one entry per period with an event, in period order, in the box score's shape
 */
export function periodScoresFromEvents(
  events: readonly MatchEvent[],
  homeTeamId: number,
  awayTeamId: number,
): MatchDetail["periodScores"] {
  const periods = new Map<number, { home: number; away: number }>();
  for (const event of events) {
    const score = periods.get(event.period) ?? { home: 0, away: 0 };
    periods.set(event.period, score);
    const { points } = getEventStyle(event.eventType);
    const teamId = getTeamIdFromEvent(event);
    if (teamId === homeTeamId) score.home += points;
    else if (teamId === awayTeamId) score.away += points;
  }
  return [...periods]
    .sort(([a], [b]) => a - b)
    .map(([period, { home, away }]) => ({ period, home, away }));
}
