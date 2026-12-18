// apps/frontend/features/matches/utils/eventHelpers.ts
import { Circle } from "lucide-react";

import { EVENT_CATEGORY_COLOR } from "@/features/matches/constants/eventColors";
import { eventConfig } from "@/features/matches/constants/eventConfig";
import type { EventStyle } from "@/features/matches/types/EventStyle";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { EventCategory } from "@/shared/constants/eventCategories";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";

// ---------------------------------------------------------------------------
// Event-style lookup
// ---------------------------------------------------------------------------

/**
 * Returns display config (icon, color, label, category) for a given event type.
 *
 * `color` is derived from the category rather than stored per event type, so
 * the 40 entries in `eventConfig` cannot drift from each other or from the
 * contrast the tokens guarantee. See `eventColors.ts`.
 *
 * @param eventType - the raw event type from the API
 * @returns the display config; an unrecognised type falls back to a neutral marker rather than throwing
 */
export function getEventStyle(eventType: string): EventStyle {
  const configured: Omit<EventStyle, "color"> | undefined = (
    eventConfig as Record<string, Omit<EventStyle, "color"> | undefined>
  )[eventType];

  const base = configured ?? {
    icon: Circle,
    eventCategory: EventCategory.OTHER,
    points: 0,
  };

  return { ...base, color: EVENT_CATEGORY_COLOR[base.eventCategory] };
}

// ---------------------------------------------------------------------------
// Team-id resolution
// ---------------------------------------------------------------------------

/**
 * Extracts the owning team-id from an event: the team it names, for an event
 * no player makes (a timeout), else via its player roles.
 *
 * @param event - the event to attribute
 * @returns the owning team's id, or `undefined` when it names no team and no player in a qualifying role is present
 */
export function getTeamIdFromEvent(event: MatchEvent): number | undefined {
  if (event.teamId !== null) return event.teamId;

  // Substitution events – either the exiting or entering player owns the team.
  if (event.eventType === EventType.SUBSTITUTION) {
    const player = event.players?.find((p) =>
      ([Role.EXITING_PLAYER, Role.ENTERING_PLAYER] as Role[]).includes(p.role),
    );
    return player?.player.team.id;
  }

  // All other events – the "primary actor" owns the team.
  const primaryPlayer = event.players?.find((p) =>
    (
      [
        Role.SHOOTER,
        Role.FOULER,
        Role.REBOUNDER,
        Role.ASSISTER,
        Role.STEALER,
        Role.BLOCKER,
        Role.WINNER,
      ] as Role[]
    ).includes(p.role),
  );
  return primaryPlayer?.player.team.id;
}

// ---------------------------------------------------------------------------
// Description tokenizer
// ---------------------------------------------------------------------------

/** One run of a match-event description: plain text, or a player's name. */
export type EventDescriptionToken =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "player";
      readonly text: string;
      readonly playerId: number;
    };

/**
 * Splits a description into runs, marking the ones that are a player's name so
 * the caller can render them as links.
 *
 * **Returns data, not markup.** Rendering an HTML string here would put the
 * timeline's safety on the description never containing anything tag-shaped —
 * an invariant owned by the message catalogue rather than by this file. Tokens let
 * React build the anchors instead.
 *
 * The description is scanned **once, left to right, consuming each hit** before
 * continuing. Repeated whole-string replacement would re-scan text it had
 * already rewritten, so a player whose name occurs inside another's would be
 * wrapped twice and the anchors would nest.
 *
 * @param description - the event's translated sentence (see `describeEvent`)
 * @param eventPlayers - the players to recognise; absent or empty yields a single text token
 * @returns the description as alternating text and player runs, for the caller to render
 */
export function tokenizeEventDescription(
  description: string,
  eventPlayers?: MatchEvent["players"],
): EventDescriptionToken[] {
  if (!eventPlayers || eventPlayers.length === 0)
    return [{ kind: "text", text: description }];

  // Longest first, so "Jean Martin" wins over "Martin" at the same index.
  // Deduplicated because an event lists a player once per role, and two
  // tokens for one name would be one link too many.
  const names = [
    ...new Map(eventPlayers.map(({ player }) => [player.name, player.id])),
  ].sort(([a], [b]) => b.length - a.length);

  const tokens: EventDescriptionToken[] = [];
  let pending = "";
  let index = 0;

  const flushPending = () => {
    if (pending) {
      tokens.push({ kind: "text", text: pending });
      pending = "";
    }
  };

  while (index < description.length) {
    const hit = names.find(([name]) => description.startsWith(name, index));

    if (hit) {
      const [name, playerId] = hit;
      flushPending();
      tokens.push({ kind: "player", text: name, playerId });
      index += name.length;
    } else {
      pending += description[index];
      index += 1;
    }
  }

  flushPending();
  return tokens;
}
