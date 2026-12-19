// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-timeline/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import { Text } from "@/shared/components/typography/Text";

import type { Play, PlayReveal } from "../plays";
import type { TeamNames } from "../sides";
import { groupByPeriod, scorePeriods } from "./periods";
import { PeriodSection } from "./PeriodSection";
import { TimelineLegend } from "./TimelineLegend";
import type { PeriodStanding } from "./types";

interface EventTimelineProps {
  /** The match's points per period, which head the period sections. */
  readonly periodScores: MatchDetail["periodScores"];
  /** The plays the filters keep, in display order. */
  readonly shownPlays: readonly Play[];
  /** The plays run newest first. */
  readonly latestFirst: boolean;
  /** Each side's team name. */
  readonly teamNames: TeamNames;
  /** The jump the reader just made to a play, if any. */
  readonly reveal: PlayReveal | null;
  /**
   * Where the match's last period stands: `final` once the match is over,
   * `ended` between periods of a match being played (before an overtime too),
   * `running` while it is being played.
   */
  readonly lastPeriod: PeriodStanding;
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
  teamNames,
  reveal,
  lastPeriod: lastPeriodStanding,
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
      <TimelineLegend teamNames={teamNames} />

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
              standing={period === lastPeriod ? lastPeriodStanding : "ended"}
              plays={plays}
              latestFirst={latestFirst}
              teamNames={teamNames}
              reveal={reveal}
            />
          ))}
        </div>
      )}
    </div>
  );
}
