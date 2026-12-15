// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/index.tsx
import { useMemo } from "react";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";

import type { Play } from "../plays";
import type { TeamNames } from "../sides";
import { FlowChart } from "./FlowChart";
import { marginPoints, periodEnds, summarizeMatch } from "./matchFlow";
import { SummaryFigures } from "./SummaryFigures";

interface MatchFlowProps {
  /** Every play of the match, in match order, whatever the filters show. */
  readonly plays: readonly Play[];
  /** The match's events, from which each period's buzzer is read. */
  readonly events: readonly MatchEvent[];
  /** When the match started, to place plays in game time. */
  readonly tipOff: Date | string;
  /** Each side's team name. */
  readonly teamNames: TeamNames;
  /** Called with the play the reader asked to go to from the chart. */
  readonly onGoToPlay: (play: Play) => void;
}

/**
 * The shape of the whole match, above the play-by-play: the summary figures,
 * then the score-margin chart. Neither follows the filters below them, so
 * both are derived here from the whole match.
 */
export function MatchFlow({
  plays,
  events,
  tipOff,
  teamNames,
  onGoToPlay,
}: MatchFlowProps) {
  const summary = useMemo(() => summarizeMatch(plays), [plays]);
  const margins = useMemo(() => marginPoints(plays, tipOff), [plays, tipOff]);
  const ends = useMemo(() => periodEnds(events, tipOff), [events, tipOff]);

  return (
    <div className="flex flex-col gap-2">
      <SummaryFigures summary={summary} teamNames={teamNames} />
      <FlowChart
        points={margins}
        periodEnds={ends}
        teamNames={teamNames}
        onGoTo={onGoToPlay}
      />
    </div>
  );
}
