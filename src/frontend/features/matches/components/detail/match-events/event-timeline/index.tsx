// src/frontend/features/matches/components/detail/match-events/event-timeline/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { EventStyle } from "@/features/matches/types/EventStyle";
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { Text } from "@/shared/components/typography/Text";

import type { Play, PlayReveal } from "../plays";
import { groupByPeriod, scorePeriods } from "./periods";
import { PeriodSection } from "./PeriodSection";
import { TimelineLegend } from "./TimelineLegend";

interface EventTimelineProps {
  /** The match's points per period, which head the period sections. */
  readonly periodScores: MatchDetail["periodScores"];
  /** The plays the filters keep, in display order. */
  readonly shownPlays: readonly Play[];
  /** The plays run newest first. */
  readonly latestFirst: boolean;
  readonly homeTeam: MatchTeam;
  readonly awayTeam: MatchTeam;
  readonly getEventStyle: (eventType: string) => EventStyle;
  /** The jump the reader just made to a play, if any. */
  readonly reveal: PlayReveal | null;
}

/**
 * The match's play-by-play: one section per period, each headed by the
 * period's score, its plays in a single column below.
 *
 * The team of an event is carried by colour (the home and away roles) in a
 * stripe on every row, so the legend above is what ties a colour to a team.
 * The period scores are the match's, not the shown plays', so a header keeps
 * the period's real score whatever is filtered out, and filtering the last
 * period out does not promote another one to "final".
 */
export function EventTimeline({
  periodScores: matchPeriodScores,
  shownPlays,
  latestFirst,
  homeTeam,
  awayTeam,
  getEventStyle,
  reveal,
}: EventTimelineProps) {
  const tMatches = useTranslations("matches");
  const periods = useMemo(() => groupByPeriod(shownPlays), [shownPlays]);
  const periodScores = useMemo(
    () => scorePeriods(matchPeriodScores),
    [matchPeriodScores],
  );
  const lastPeriod = Math.max(...periodScores.keys());

  return (
    <div>
      <TimelineLegend homeTeam={homeTeam} awayTeam={awayTeam} />

      {periods.length === 0 ? (
        <Text variant="caption" className="py-8 text-center">
          {tMatches("matchEvents.noMatchingEvents")}
        </Text>
      ) : (
        // `overflow-clip`, not `overflow-hidden`: it rounds the corners
        // without becoming a scroll container, which would pin the sticky
        // period headers to this box instead of the page.
        <div className="rounded-xl border border-divide overflow-clip">
          {periods.map(({ period, plays }) => (
            <PeriodSection
              key={period}
              period={period}
              score={periodScores.get(period)}
              isLast={period === lastPeriod}
              plays={plays}
              latestFirst={latestFirst}
              homeTeam={homeTeam}
              awayTeam={awayTeam}
              getEventStyle={getEventStyle}
              reveal={reveal}
            />
          ))}
        </div>
      )}
    </div>
  );
}
