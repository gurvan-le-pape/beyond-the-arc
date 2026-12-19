// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-timeline/usePlayDescription.ts
import { useFormatter, useTranslations } from "next-intl";

import type { EventStyle } from "@/features/matches/types/EventStyle";
import {
  describeEvent,
  nameInRole,
} from "@/features/matches/utils/eventDescription";
import {
  type EventDescriptionToken,
  tokenizeEventDescription,
} from "@/features/matches/utils/eventHelpers";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";

import { FREE_THROWS, type Play, REBOUNDS } from "../plays";

/** What a play's row says: its label, its free throws, and its sentence. */
export interface PlayDescription {
  readonly label: string;
  /** The free throws folded into the play; `null` when it has none. */
  readonly freeThrows: {
    readonly made: number;
    readonly attempted: number;
  } | null;
  /** The sentence split into runs, player names marked; empty when there is none. */
  readonly tokens: readonly EventDescriptionToken[];
}

/**
 * The label and sentence of one row of the timeline.
 *
 * A lone event reads as its own label and sentence. A foul with its free
 * throws keeps the foul's, followed by how many went in. A miss or a block
 * keeps its own, followed by who took the rebound and which one it was. Simultaneous
 * substitutions read as one sentence listing everyone who came in and went
 * out, in the locale's list format. Every player named in any of the play's
 * events becomes a link.
 *
 * @param play - the play to describe
 * @param style - the display config of the play's lead event
 * @returns the row's label, free throws and sentence
 */
export function usePlayDescription(
  play: Play,
  style: EventStyle,
): PlayDescription {
  const t = useTranslations("matches");
  const format = useFormatter();

  const events = [play.lead, ...play.followers];
  const players = events.flatMap((event) => event.players ?? []);
  const tokenize = (text: string) =>
    text ? tokenizeEventDescription(text, players) : [];

  if (play.lead.eventType === EventType.SUBSTITUTION && play.followers.length) {
    const names = (role: string) =>
      format.list(events.map((event) => nameInRole(event, role) ?? ""));
    return {
      label: t("matchEvents.substitutions"),
      freeThrows: null,
      tokens: tokenize(
        t("matchEvents.descriptions.substitutionGroup", {
          entering: names(Role.ENTERING_PLAYER),
          exiting: names(Role.EXITING_PLAYER),
        }),
      ),
    };
  }

  const description = describeEvent(play.lead);
  const sentence = description
    ? t(`matchEvents.descriptions.${description.key}`, description.values)
    : "";
  // Outside substitutions, a play folds in free throws, then a rebound.
  const shots = play.followers.filter((event) =>
    FREE_THROWS.has(event.eventType),
  );
  const freeThrows =
    shots.length > 0
      ? {
          made: shots.filter(
            (event) => event.eventType === EventType.FREE_THROW_MADE,
          ).length,
          attempted: shots.length,
        }
      : null;
  const rebound = play.followers.find((event) => REBOUNDS.has(event.eventType));
  // The row's label is the shot's, so the sentence says which rebound it was.
  const reboundSentence =
    rebound &&
    t(
      rebound.eventType === EventType.OFFENSIVE_REBOUND
        ? "matchEvents.descriptions.offensiveRebound"
        : "matchEvents.descriptions.defensiveRebound",
      { rebounder: nameInRole(rebound, Role.REBOUNDER) ?? "" },
    );

  return {
    label: style.labelKey ? t(style.labelKey) : play.lead.eventType,
    freeThrows,
    tokens: tokenize(
      [
        sentence,
        freeThrows && t("matchEvents.freeThrows", freeThrows),
        reboundSentence,
      ]
        .filter(Boolean)
        .join(" "),
    ),
  };
}
