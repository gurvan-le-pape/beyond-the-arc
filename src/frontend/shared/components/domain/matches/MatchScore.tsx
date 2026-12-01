// src/frontend/shared/components/domain/matches/MatchScore.tsx
import { useTranslations } from "next-intl";

import { Badge } from "@/shared/components/primitives/Badge";
import { MatchStatus } from "@/shared/constants/match-statuses";
import { cn } from "@/shared/utils/cn";
import { matchWinner } from "@/shared/utils/matchWinner";

type MatchScoreVariant = "list" | "compact" | "hero";

const CONTAINER_CLASSES: Record<MatchScoreVariant, string> = {
  list: "flex items-center gap-3",
  compact: "text-xl font-bold text-text-heading",
  hero: "flex items-center gap-3",
};

const DASH_CLASSES: Record<MatchScoreVariant, string> = {
  list: "text-xl text-text-secondary",
  compact: "mx-1.5 text-text-secondary",
  hero: "text-xl md:text-2xl text-text-secondary",
};

function scoreClasses(variant: MatchScoreVariant, isWinner: boolean): string {
  switch (variant) {
    case "list":
      return isWinner
        ? "text-2xl font-bold text-text-heading"
        : "text-2xl font-normal text-text-body";
    case "compact":
      return isWinner ? "text-text-heading" : "text-text-secondary";
    case "hero":
      return cn(
        "text-2xl md:text-4xl font-bold tabular-nums transition-colors duration-200",
        isWinner ? "text-text-heading" : "text-text-secondary",
      );
  }
}

interface MatchScoreProps {
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly status: MatchStatus;
  readonly variant: MatchScoreVariant;
}

/**
 * Shared home/away score pair, used by match cards and rows and the match
 * detail hero. `variant` reproduces each call site's existing look
 * (size + winner emphasis). A match that is not completed has no score to show,
 * so it shows a badge saying why, at every variant.
 */
export function MatchScore({
  homeScore,
  awayScore,
  status,
  variant,
}: MatchScoreProps) {
  const tMatches = useTranslations("matches");

  if (status !== MatchStatus.COMPLETED) {
    return (
      <Badge variant="outline" size="md">
        {tMatches(
          status === MatchStatus.FAILED ? "resultUnavailable" : "upcoming",
        )}
      </Badge>
    );
  }

  const winner = matchWinner(homeScore, awayScore);
  const isHomeWinner = winner === "home";
  const isAwayWinner = winner === "away";
  const homeSpan = (
    <span className={scoreClasses(variant, isHomeWinner)}>{homeScore}</span>
  );
  const awaySpan = (
    <span className={scoreClasses(variant, isAwayWinner)}>{awayScore}</span>
  );

  return (
    <div className={CONTAINER_CLASSES[variant]}>
      {homeSpan}
      <span className={DASH_CLASSES[variant]}>–</span>
      {awaySpan}
    </div>
  );
}
