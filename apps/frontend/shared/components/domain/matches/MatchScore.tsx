// apps/frontend/shared/components/domain/matches/MatchScore.tsx
import { useTranslations } from "next-intl";

import { Badge } from "@/shared/components/primitives/Badge";
import { MatchStatus } from "@/shared/constants/matchStatuses";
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

interface StatusBadgeProps {
  readonly status: MatchStatus;
}

/** What a match with no score to show says instead. */
function StatusBadge({ status }: StatusBadgeProps) {
  const tMatches = useTranslations("matches");

  if (status === MatchStatus.LIVE) {
    return (
      <Badge variant="error" size="md">
        {tMatches("live")}
      </Badge>
    );
  }

  return (
    <Badge variant="outline" size="md">
      {tMatches(
        status === MatchStatus.FAILED ? "resultUnavailable" : "upcoming",
      )}
    </Badge>
  );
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
 * (size + winner emphasis). A match being played shows its running score when
 * it is given one, both sides at the winner's weight, since it has a leader
 * and no winner yet. Any other match that is not completed, or a live one given no
 * score, shows a badge saying why instead, at every variant.
 */
export function MatchScore({
  homeScore,
  awayScore,
  status,
  variant,
}: MatchScoreProps) {
  const isLive = status === MatchStatus.LIVE;
  const hasScore =
    (isLive || status === MatchStatus.COMPLETED) &&
    homeScore !== null &&
    awayScore !== null;

  if (!hasScore) return <StatusBadge status={status} />;

  // Both scores of a match being played carry the winner's weight: it has a
  // leader, not a winner, and neither side is the loser yet.
  const winner = matchWinner(homeScore, awayScore);
  const homeSpan = (
    <span className={scoreClasses(variant, isLive || winner === "home")}>
      {homeScore}
    </span>
  );
  const awaySpan = (
    <span className={scoreClasses(variant, isLive || winner === "away")}>
      {awayScore}
    </span>
  );

  return (
    <div className={CONTAINER_CLASSES[variant]}>
      {homeSpan}
      <span className={DASH_CLASSES[variant]}>–</span>
      {awaySpan}
    </div>
  );
}
