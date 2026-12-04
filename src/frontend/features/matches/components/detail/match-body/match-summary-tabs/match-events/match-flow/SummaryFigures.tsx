// src/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/SummaryFigures.tsx
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { usePeriodLabel } from "@/features/matches/hooks/usePeriodLabel";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { formatClock } from "@/features/matches/utils/formatClock";
import { cn } from "@/shared/utils/cn";

import { type Side, SIDE_TONE } from "../sides";
import type { MatchSummary } from "./matchFlow";

interface FigureProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly detail: ReactNode;
}

/**
 * One figure: its name, the number, and a line saying whose or when.
 *
 * @param props - the figure's three lines
 * @returns a group of the figures' description list
 */
function Figure({ label, value, detail }: FigureProps) {
  return (
    <div className="min-w-0 rounded-xl border border-divide surface-raised px-3 py-2.5">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="text-lg font-bold leading-snug text-text-heading tabular-nums">
        {value}
      </dd>
      <dd className="truncate text-xs text-text-secondary">{detail}</dd>
    </div>
  );
}

interface SummaryFiguresProps {
  readonly summary: MatchSummary;
  readonly homeTeam: MatchTeam;
  readonly awayTeam: MatchTeam;
}

/**
 * The shape of the match in four figures: lead changes and ties, each side's
 * biggest lead, the best run, and when the winner went ahead for good. The
 * last is left out of a match that ended level.
 */
export function SummaryFigures({
  summary,
  homeTeam,
  awayTeam,
}: SummaryFiguresProps) {
  const t = useTranslations("matches.matchEvents");
  const periodAbbr = usePeriodLabel().short;

  const nameOf = (side: Side) =>
    side === "home" ? homeTeam.teamName : awayTeam.teamName;

  const { leadChanges, ties, biggestLead, bestRun, decidingPlay } = summary;

  return (
    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Figure
        label={t("leadChanges")}
        value={leadChanges}
        detail={t("ties", { count: ties })}
      />
      <Figure
        label={t("biggestLead")}
        value={
          <>
            <span className={SIDE_TONE.home.ink}>
              +{biggestLead.home?.margin ?? 0}
            </span>
            {" / "}
            <span className={SIDE_TONE.away.ink}>
              +{biggestLead.away?.margin ?? 0}
            </span>
          </>
        }
        detail={t("homeAway")}
      />
      <Figure
        label={t("bestRun")}
        value={bestRun ? `${bestRun.points}–0` : "—"}
        detail={
          bestRun && (
            <span className={cn("font-semibold", SIDE_TONE[bestRun.side].ink)}>
              {nameOf(bestRun.side)}
            </span>
          )
        }
      />
      {decidingPlay?.scoringSide !== undefined && (
        <Figure
          label={t("ledForGood")}
          value={`${periodAbbr(decidingPlay.period)} ${formatClock(decidingPlay.lead.secondsLeft)}`}
          detail={
            <span
              className={cn(
                "font-semibold",
                SIDE_TONE[decidingPlay.scoringSide].ink,
              )}
            >
              {nameOf(decidingPlay.scoringSide)}
            </span>
          }
        />
      )}
    </dl>
  );
}
