// apps/frontend/features/matches/components/detail/live-matchup/LiveStatusLine.tsx
import { useTranslations } from "next-intl";

import { usePeriodLabel } from "@/features/matches/hooks/usePeriodLabel";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { formatClock } from "@/features/matches/utils/formatClock";

import { liveStatus } from "./liveStatus";

interface LiveStatusLineProps {
  /** The match's events so far, in order. */
  readonly events: readonly MatchEvent[];
}

/**
 * The line under a live match's score: a pulsing dot and where the match
 * stands — `Q2 · 1:21`, `Half-time`, `End of Q3`, `OT · 3:12`. The red line is
 * what says the match is live, so the header carries no separate badge;
 * screen readers get the word itself.
 */
export function LiveStatusLine({ events }: LiveStatusLineProps) {
  const t = useTranslations("matches");
  const periodAbbr = usePeriodLabel().short;
  const status = liveStatus(events);

  let text: string;
  switch (status.kind) {
    case "tipOff":
      text = t("liveStatus.tipOff");
      break;
    case "break":
      text = status.halfTime
        ? t("liveStatus.halfTime")
        : t("liveStatus.periodEnd", { period: periodAbbr(status.period) });
      break;
    case "running":
      text = t("liveStatus.clock", {
        period: periodAbbr(status.period),
        clock: formatClock(status.secondsLeft),
      });
      break;
  }

  return (
    <p className="flex items-center gap-2 text-sm md:text-base font-bold text-ink-error tabular-nums">
      <span
        aria-hidden="true"
        className="size-2 rounded-full bg-solid-error motion-safe:animate-pulse"
      />
      <span className="sr-only">{t("live")}</span>
      {text}
    </p>
  );
}
