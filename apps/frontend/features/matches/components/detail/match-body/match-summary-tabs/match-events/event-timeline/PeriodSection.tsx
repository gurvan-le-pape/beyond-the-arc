// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-timeline/PeriodSection.tsx
import { useTranslations } from "next-intl";
import { Fragment, useId } from "react";

import { usePeriodLabel } from "@/features/matches/hooks/usePeriodLabel";
import { getEventStyle } from "@/features/matches/utils/eventHelpers";
import { Text } from "@/shared/components/typography/Text";

import type { Play, PlayReveal } from "../plays";
import { SIDE_CHUNKS, type TeamNames } from "../sides";
import type { PeriodScore } from "./periods";
import { RunDivider } from "./RunDivider";
import { TimelineEventRow } from "./TimelineEventRow";
import type { PeriodStanding } from "./types";

interface PeriodSectionProps {
  /** 1-based; 5 and above are overtimes. */
  readonly period: number;
  /** The period's score; absent only if the match has no event in it. */
  readonly score: PeriodScore | undefined;
  /** How the period stands, which says what its header gives after its points. */
  readonly standing: PeriodStanding;
  readonly plays: readonly Play[];
  /** The plays run newest first: a run's band then goes above its last basket. */
  readonly latestFirst: boolean;
  /** Each side's team name. */
  readonly teamNames: TeamNames;
  /** The jump the reader just made to a play, if any. */
  readonly reveal: PlayReveal | null;
}

/**
 * One period of the play-by-play: a header with the period's own points and
 * the score at its end, over the list of its plays.
 *
 * The header sticks under the site header (`top-16`, the header's height)
 * while its period scrolls past, so a reader deep in a quarter still sees
 * which one it is and how it ended.
 */
export function PeriodSection({
  period,
  score,
  standing,
  plays,
  latestFirst,
  teamNames,
  reveal,
}: PeriodSectionProps) {
  const t = useTranslations("matches.matchEvents");
  const headingId = useId();

  const name = usePeriodLabel().long(period);

  return (
    <section aria-labelledby={headingId}>
      {/* Filled because rows scroll under it; one step above the page, which
          the timeline sits on. */}
      <div className="sticky top-16 z-raised surface-subtle flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-3 sm:px-4 py-2 border-b border-divide tabular-nums">
        <Text variant="title" as="h3" id={headingId}>
          {name}
        </Text>
        {score && (
          <>
            <Text variant="caption" as="span">
              {t.rich("periodPoints", {
                home: score.home,
                away: score.away,
                ...SIDE_CHUNKS,
              })}
            </Text>
            {standing !== "running" && (
              <Text variant="caption" as="span" className="ml-auto">
                {t(standing === "final" ? "finalScore" : "periodEndScore", {
                  home: score.homeTotal,
                  away: score.awayTotal,
                })}
              </Text>
            )}
          </>
        )}
      </div>

      <ul aria-labelledby={headingId}>
        {plays.map((play) => {
          const row = (
            <TimelineEventRow
              play={play}
              teamNames={teamNames}
              style={getEventStyle(play.lead.eventType)}
              reveal={play.lead.id === reveal?.playId ? reveal : null}
            />
          );
          const run = play.runEnded;
          if (!run) return <Fragment key={play.lead.id}>{row}</Fragment>;

          const divider = (
            <RunDivider
              points={run.points}
              side={run.side}
              teamName={teamNames[run.side]}
            />
          );
          return (
            <Fragment key={play.lead.id}>
              {latestFirst ? divider : row}
              {latestFirst ? row : divider}
            </Fragment>
          );
        })}
      </ul>
    </section>
  );
}
