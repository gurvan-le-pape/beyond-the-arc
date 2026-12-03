// src/frontend/features/matches/components/detail/match-events/event-timeline/TimelineEventRow.tsx
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import type { EventStyle } from "@/features/matches/types/EventStyle";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { cn } from "@/shared/utils/cn";

import type { Play, PlayReveal } from "../plays";
import { formatClock } from "../plays";
import { EventScore } from "./EventScore";
import { usePlayDescription } from "./usePlayDescription";

const STRIPE = {
  home: "bg-solid-home",
  away: "bg-solid-away",
} as const;

interface TimelineEventRowProps {
  readonly play: Play;
  readonly homeTeam: MatchTeam;
  readonly awayTeam: MatchTeam;
  /** Resolved display config for the play's lead event. */
  readonly style: EventStyle;
  /**
   * The reader's jump to this play, while it lasts: on each one the row scrolls
   * into view and takes focus, and it stays tinted while this is set.
   */
  readonly reveal: PlayReveal | null;
}

/**
 * One play of the play-by-play, as a list item: clock, team stripe, icon,
 * label and sentence, and the score when the play scored.
 *
 * The stripe's colour is the only visual sign of the team, so the team's name
 * is also written out for screen readers. A play with no team (no player in a
 * qualifying role) gets a neutral stripe and no name. The icon is dropped
 * below `sm`, where the sentence needs the width.
 *
 * The row takes focus from script only (`tabIndex={-1}`), so a jump from the
 * flow chart can land on it.
 */
export function TimelineEventRow({
  play,
  homeTeam,
  awayTeam,
  style,
  reveal,
}: TimelineEventRowProps) {
  const tMatches = useTranslations("matches");
  const { label, freeThrows, tokens } = usePlayDescription(play, style);
  const Icon = style.icon;
  const row = useRef<HTMLLIElement>(null);

  // Runs after the render that shows the row, which is also the one that
  // widens the filters to include it when they hid it.
  useEffect(() => {
    if (reveal === null) return;
    const reduceMotion = globalThis.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    row.current?.scrollIntoView({
      block: "center",
      behavior: reduceMotion ? "auto" : "smooth",
    });
    row.current?.focus({ preventScroll: true });
  }, [reveal]);

  const sideOf = (teamId: number | undefined) => {
    if (teamId === homeTeam.teamId) return "home";
    if (teamId === awayTeam.teamId) return "away";
    return undefined;
  };
  const side = sideOf(play.teamId);
  const scoredBy = sideOf(play.scoringTeamId);

  return (
    <li
      ref={row}
      tabIndex={-1}
      className={cn(
        "grid grid-cols-[2.75rem_3px_minmax(0,1fr)_auto] sm:grid-cols-[3rem_3px_1.25rem_minmax(0,1fr)_auto] gap-x-3 items-start px-3 sm:px-4 py-2.5 border-b border-divide/60 last:border-b-0 outline-none transition-colors duration-700",
        reveal !== null && "bg-tint-primary",
      )}
    >
      <span className="font-mono text-xs text-text-secondary tabular-nums pt-0.5">
        {formatClock(play.lead.secondsLeft)}
      </span>

      <span
        aria-hidden="true"
        className={cn(
          "self-stretch rounded-full",
          side ? STRIPE[side] : "bg-divide",
        )}
      />

      <Icon
        aria-hidden="true"
        className={cn("hidden sm:block size-5 shrink-0", style.color)}
      />

      <div className="min-w-0">
        {side && (
          <span className="sr-only">
            {side === "home" ? homeTeam.teamName : awayTeam.teamName}
          </span>
        )}
        <p className={cn("font-semibold text-sm", style.color)}>
          {label}
          {freeThrows && (
            <span className="ml-2 px-1.5 rounded-md bg-surface-inset font-mono font-medium text-xs text-text-emphasis">
              {tMatches("matchEvents.freeThrowsShort", freeThrows)}
            </span>
          )}
        </p>
        {/* The player names are real anchors rendered by React, not an HTML
            string handed to dangerouslySetInnerHTML, so nothing here depends
            on the description being tag-free. */}
        {tokens.length > 0 && (
          <p className="text-sm text-text-body break-words">
            {tokens.map((token, index) =>
              token.kind === "player" ? (
                <TextLink
                  // The tokens are positional runs of one string, so the index
                  // *is* the identity — there is no stabler key, and a token
                  // never moves without the whole description changing.
                  key={`${index}-${token.text}`}
                  href={`/players/${token.playerId}`}
                >
                  {token.text}
                </TextLink>
              ) : (
                token.text
              ),
            )}
          </p>
        )}
      </div>

      {scoredBy ? (
        <EventScore
          homeScore={play.homeScore}
          awayScore={play.awayScore}
          scoredBy={scoredBy}
          swing={play.swing}
        />
      ) : (
        <span />
      )}
    </li>
  );
}
