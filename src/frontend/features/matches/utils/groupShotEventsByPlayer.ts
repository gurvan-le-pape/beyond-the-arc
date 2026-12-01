// src/frontend/features/matches/utils/groupShotEventsByPlayer.ts
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { EventCategory } from "@/shared/constants/event-categories";
import { Role } from "@/shared/constants/roles";
import type { ShotEvent } from "@/shared/types/ShotEvent";

import { getEventStyle } from "./eventHelpers";

/**
 * Groups a match's shots by the shooting player's id, keeping of each event
 * only what a shot chart reads: its location and whether it went in, which
 * the event config's category says (an and-one is made, a block is not).
 *
 * A shot event is one that has a `shotLocation` and a player who took the
 * shot: `SHOOTER` on a made or missed shot, `BLOCKED` on a blocked one. Other
 * events are ignored. The returned map is keyed by that player's id.
 *
 * @param events - every event in the match; non-shots are skipped
 * @returns shots (location and made) keyed by shooter id — a player who took none has no key at all
 */
export function groupShotEventsByPlayer(
  events: MatchEvent[],
): Record<number, ShotEvent[]> {
  const shotEventsByPlayer: Record<number, ShotEvent[]> = {};

  for (const event of events) {
    const shooter = event.players?.find(
      (p) => p.role === Role.SHOOTER || p.role === Role.BLOCKED,
    );
    if (event.shotLocation === null || !shooter) continue;

    const playerId = shooter.player.id;
    shotEventsByPlayer[playerId] ??= [];
    shotEventsByPlayer[playerId].push({
      x: event.shotLocation.x,
      y: event.shotLocation.y,
      made: getEventStyle(event.eventType).eventCategory === EventCategory.MADE,
    });
  }

  return shotEventsByPlayer;
}
