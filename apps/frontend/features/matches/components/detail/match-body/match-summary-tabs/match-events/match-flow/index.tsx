// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/index.tsx
import { useMemo } from "react";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";

import type { Play } from "../plays";
import type { TeamNames } from "../sides";
import { FlowChart } from "./FlowChart";
import {
  livePeriodEnds,
  marginPoints,
  periodEnds,
  summarizeMatch,
} from "./matchFlow";
import { SummaryFigures } from "./SummaryFigures";

interface MatchFlowProps {
  /** Every play of the match, in match order, whatever the filters show. */
  readonly plays: readonly Play[];
  /** The match's events, from which each period's buzzer is read. */
  readonly events: readonly MatchEvent[];
  /** Each side's team name. */
  readonly teamNames: TeamNames;
  /** Called with the play the reader asked to go to from the chart. */
  readonly onGoToPlay: (play: Play) => void;
  /**
   * The match is being played: the axis spans the whole match, the line stops
   * at the latest event, and there is no "ahead for good" yet.
   */
  readonly isLive: boolean;
}

/**
 * The shape of the whole match, above the play-by-play: the summary figures,
 * then the score-margin chart. Neither follows the filters below them, so
 * both are derived here from the whole match.
 */
export function MatchFlow({
  plays,
  events,
  teamNames,
  onGoToPlay,
  isLive,
}: MatchFlowProps) {
  // Who went ahead for good is known only once the match is over: while it is
  // being played, the side ahead now may not stay ahead.
  const summary = useMemo(() => {
    const shape = summarizeMatch(plays);
    return isLive ? { ...shape, decidingPlay: null } : shape;
  }, [plays, isLive]);
  const margins = useMemo(() => marginPoints(plays), [plays]);
  const ends = useMemo(
    () => (isLive ? livePeriodEnds(events) : periodEnds(events)),
    [events, isLive],
  );
  const until = isLive
    ? (events[events.length - 1] as MatchEvent | undefined)?.gameSeconds
    : undefined;

  return (
    <div className="flex flex-col gap-2">
      <SummaryFigures summary={summary} teamNames={teamNames} />
      <FlowChart
        points={margins}
        periodEnds={ends}
        teamNames={teamNames}
        onGoTo={onGoToPlay}
        until={until}
      />
    </div>
  );
}
