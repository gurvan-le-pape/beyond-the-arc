// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-filters/pickablePlayers.ts
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";

/** A player the timeline can be filtered to: what the picker shows of one. */
export interface PickablePlayer {
  readonly id: number;
  readonly name: string;
  readonly number: number;
}

/**
 * The players of one side the timeline can be filtered to.
 *
 * The box score lists the whole squad, but it is written at the final
 * whistle. Until then the players are the side's players named in the events
 * so far, which are all a filter could find plays for anyway; the list grows
 * as the match goes on.
 *
 * @param team - the side, with its box score players, none before the whistle
 * @param events - the match's events
 * @returns the side's players, in no particular order
 */
export function pickablePlayers(
  team: MatchTeamWithStats,
  events: readonly MatchEvent[],
): PickablePlayer[] {
  if (team.players.length > 0) return team.players.map(({ player }) => player);
  const byId = new Map<number, PickablePlayer>();
  for (const event of events) {
    for (const { player } of event.players) {
      if (player.team.id === team.teamId) byId.set(player.id, player);
    }
  }
  return [...byId.values()];
}
