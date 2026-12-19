// apps/frontend/features/matches/components/list/matches-by-round/match-row/index.tsx
"use client";

import { useTranslations } from "next-intl";

import type { Match } from "@/features/matches/types/Match";
import { matchupSide } from "@/features/matches/utils/matchupSide";
import { Link } from "@/navigation";
import { Matchup } from "@/shared/components/domain/matches/Matchup";
import { Badge } from "@/shared/components/primitives/Badge";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { isMatchLinkable } from "@/shared/utils/isMatchLinkable";

import { ForfeitBadge } from "../../../ForfeitBadge";
import { LiveBadge } from "../../../LiveBadge";
import { ExpandButton } from "./ExpandButton";
import { QuarterScoresTable } from "./QuarterScoresTable";

interface MatchRowProps {
  readonly match: Match;
  readonly expanded: boolean;
  readonly onToggleExpand: (matchId: number) => void;
}

/**
 * One fixture in a matchday's list: home above away, each with its score, and
 * an expandable box score. The list around it gives the date and time, once
 * for every match that starts then.
 *
 * Controlled expansion — `expanded` and `onToggleExpand` belong to the parent,
 * which is what lets several rows stay open together.
 *
 * A match being played is marked Live beside its score so far, and its
 * quarters expand as far as they have been played.
 *
 * The matchup links to the match page unless the match failed, as every match
 * list does (`isMatchLinkable`). A forfeit was never played, so it has no
 * quarters to expand into: its F badge takes the button's place, which keeps
 * its scores in line with the other rows'.
 */
export function MatchRow({ match, expanded, onToggleExpand }: MatchRowProps) {
  const tMatches = useTranslations("matches");

  const { homeTeamScore, awayTeamScore } = match;

  const matchup = (
    <Matchup
      home={matchupSide(match.homeTeam, homeTeamScore)}
      away={matchupSide(match.awayTeam, awayTeamScore)}
      status={match.status}
      size="line"
    />
  );

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        {isMatchLinkable(match.status) ? (
          <Link
            href={`/matches/${match.id}`}
            className="min-w-0 flex-1 rounded-lg hover:text-ink-primary"
          >
            {matchup}
          </Link>
        ) : (
          <div className="min-w-0 flex-1">{matchup}</div>
        )}
        {match.status === MatchStatus.FAILED && (
          <Badge variant="outline" size="sm">
            {tMatches("resultUnavailable")}
          </Badge>
        )}
        {match.status === MatchStatus.LIVE && <LiveBadge />}
        {match.overtime && (
          <Badge variant="warning" size="sm">
            {tMatches("overtimeShort")}
          </Badge>
        )}
        {match.forfeit ? (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center">
            <ForfeitBadge short />
          </div>
        ) : (
          <ExpandButton
            expanded={expanded}
            onToggle={() => onToggleExpand(match.id)}
          />
        )}
      </div>
      {expanded && !match.forfeit && (
        <div className="mt-3 animate-slide-down">
          <QuarterScoresTable match={match} />
        </div>
      )}
    </li>
  );
}
