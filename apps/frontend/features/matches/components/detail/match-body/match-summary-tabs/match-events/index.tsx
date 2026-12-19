// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/index.tsx
"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { REGULATION_PERIODS } from "@/features/matches/utils/periods";
import { Section } from "@/shared/components/blocks/Section";
import { EmptyState } from "@/shared/components/feedback/EmptyState";
import { EventType } from "@/shared/constants/eventTypes";

import { EventFilters } from "./event-filters";
import { EventTimeline } from "./event-timeline";
import { MatchFlow } from "./match-flow";
import { useMatchEvents } from "./useMatchEvents";

/** How the timeline's last period stands, in its own terms. */
type PeriodStanding = ComponentProps<typeof EventTimeline>["lastPeriod"];

/**
 * Where a match's last period stands: over with the match, at its buzzer, or
 * still being played.
 *
 * @param events - the match's events, in order
 * @param isLive - whether the match is being played
 * @returns `final` for a match that is over, else `ended` after a buzzer and `running` before it
 */
function lastPeriodStanding(
  events: readonly MatchEvent[],
  isLive: boolean,
): PeriodStanding {
  if (!isLive) return "final";
  // `noUncheckedIndexedAccess` is off, so the cast says what the type hides:
  // a match with no event yet has no latest one.
  const latest = events[events.length - 1] as MatchEvent | undefined;
  return latest?.eventType === EventType.QUARTER_END ? "ended" : "running";
}

interface MatchEventsProps {
  readonly events: MatchEvent[];
  readonly periodScores: MatchDetail["periodScores"];
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
  /**
   * The match is being played: the plays start newest first, the chart's time
   * axis spans the whole match and its line stops at the latest play, nobody is
   * shown ahead for good, and a period still running has no end score.
   */
  readonly isLive?: boolean;
}

/**
 * The match's play-by-play: the match's shape (figures and the score-margin
 * chart), then filters over a timeline. The state and the event list live in
 * `useMatchEvents`; this lays out the three parts.
 */
export function MatchEvents({
  events,
  periodScores,
  homeTeam,
  awayTeam,
  isLive = false,
}: MatchEventsProps) {
  const tMatches = useTranslations("matches");
  const tCommon = useTranslations("common");

  const { plays, shownPlays, reveal, revealPlay, filters } = useMatchEvents(
    events,
    homeTeam.teamId,
    awayTeam.teamId,
    isLive,
  );
  const teamNames = { home: homeTeam.teamName, away: awayTeam.teamName };

  if (!events || events.length === 0) {
    return (
      <Section title={tMatches("matchEvents.title")}>
        <EmptyState
          title={tCommon("noData")}
          description={tMatches("matchEvents.noEvents")}
        />
      </Section>
    );
  }

  return (
    <Section title={tMatches("matchEvents.title")}>
      <div className="mb-6">
        <MatchFlow
          plays={plays}
          events={events}
          teamNames={teamNames}
          onGoToPlay={revealPlay}
          isLive={isLive}
        />
      </div>

      <div className="mb-6">
        <EventFilters
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          hasOvertime={periodScores.length > REGULATION_PERIODS}
          events={events}
          isLive={isLive}
          {...filters}
        />
      </div>

      <EventTimeline
        periodScores={periodScores}
        shownPlays={shownPlays}
        latestFirst={filters.latestFirst}
        teamNames={teamNames}
        reveal={reveal}
        lastPeriod={lastPeriodStanding(events, isLive)}
      />
    </Section>
  );
}
