// apps/frontend/features/matches/utils/getCurrentRound.ts
import type { Match } from "@/features/matches/types/Match";
import { MatchStatus } from "@/shared/constants/matchStatuses";

import { getSortedRounds } from "./getSortedRounds";

/**
 * The round a visitor most likely wants to see: the latest one with a match
 * live or played, so a round being played opens over its live games, and a
 * weekend in progress shows its played and pending games together. Before the first result it is the first round, and with no rounds
 * at all it is `null`.
 *
 * Played-ness comes from the status, not from the clock, so the server and the
 * browser pick the same round.
 *
 * @param groupedMatches - The pool's matches keyed by matchday
 * @returns The matchday to select, or `null` when there is none
 */
export function getCurrentRound(
  groupedMatches: Record<number, Match[]>,
): number | null {
  const rounds = getSortedRounds(groupedMatches);
  const played = rounds.filter((round) =>
    groupedMatches[round]?.some(
      (match) =>
        match.status === MatchStatus.LIVE ||
        match.status === MatchStatus.COMPLETED,
    ),
  );

  return played[played.length - 1] ?? rounds[0] ?? null;
}
