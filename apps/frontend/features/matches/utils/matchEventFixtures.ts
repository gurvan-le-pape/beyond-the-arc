// apps/frontend/features/matches/utils/matchEventFixtures.ts
import type { MatchEvent } from "@/features/matches/types/MatchEvent";

type EventPlayer = MatchEvent["players"][number];

/** When the specs' match tips off: an event's `at` counts from it. */
export const TIP_OFF = "2026-10-01T18:00:00.000Z";

/** One player of a fixture event: their role, and only what a spec reads. */
interface EventPlayerSpec {
  readonly role: string;
  readonly id: number;
  /** Their team's id; 0 when the spec does not care. */
  readonly teamId?: number;
  /** Their name; `Player {id}` when the spec does not care. */
  readonly name?: string;
}

/** A fixture event: its type, and whatever else the spec needs set. */
interface EventSpec {
  readonly id?: number;
  /** From `EventType`. */
  readonly type: string;
  readonly period?: number;
  /** Game seconds after `TIP_OFF`; fractions keep simultaneous events in order. */
  readonly at?: number;
  readonly players?: readonly EventPlayerSpec[];
  readonly shotLocation?: MatchEvent["shotLocation"];
  /** The team an event names when no player makes it (a timeout). */
  readonly teamId?: number | null;
}

/**
 * A complete match event, as the API sends one, for the matches specs.
 * Every field a spec leaves out gets a neutral value.
 *
 * @param spec - the event's type, and its id, period, time, players and shot location when they matter
 * @returns the event
 */
export function eventOf({
  id = 1,
  type,
  period = 1,
  at = 0,
  players = [],
  shotLocation = null,
  teamId = null,
}: EventSpec): MatchEvent {
  return {
    id,
    // The specs name types and roles with the shared constants, typed `string`.
    eventType: type as MatchEvent["eventType"],
    occurredAt: new Date(Date.parse(TIP_OFF) + at * 1000).toISOString(),
    period,
    secondsLeft: 600,
    gameSeconds: Math.floor(at),
    players: players.map(({ role, id: playerId, teamId = 0, name }) => ({
      role: role as EventPlayer["role"],
      player: {
        id: playerId,
        name: name ?? `Player ${playerId}`,
        number: 0,
        team: { id: teamId, number: 1, club: { id: teamId, name: "Club" } },
      },
    })),
    shotLocation,
    teamId,
  };
}
