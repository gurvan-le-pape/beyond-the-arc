// src/frontend/features/matches/components/detail/match-events/index.tsx
"use client";

import { useTranslations } from "next-intl";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { getEventStyle } from "@/features/matches/utils/eventHelpers";
import { REGULATION_PERIODS } from "@/features/matches/utils/periods";
import { Section } from "@/shared/components/blocks/Section";
import { EmptyState } from "@/shared/components/feedback/EmptyState";

import { EventFilters } from "./event-filters";
import { EventTimeline } from "./event-timeline";
import { MatchFlow } from "./match-flow";
import { useMatchEvents } from "./useMatchEvents";

interface MatchEventsProps {
  readonly events: MatchEvent[];
  readonly periodScores: MatchDetail["periodScores"];
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
  readonly matchDate: Date | string;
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
  matchDate,
}: MatchEventsProps) {
  const tMatches = useTranslations("matches");
  const tCommon = useTranslations("common");

  const { plays, shownPlays, reveal, revealPlay, filters } = useMatchEvents(
    events,
    homeTeam.teamId,
    awayTeam.teamId,
  );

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
          tipOff={matchDate}
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          onGoToPlay={revealPlay}
        />
      </div>

      <div className="mb-6">
        <EventFilters
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          hasOvertime={periodScores.length > REGULATION_PERIODS}
          {...filters}
        />
      </div>

      <EventTimeline
        periodScores={periodScores}
        shownPlays={shownPlays}
        latestFirst={filters.latestFirst}
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        getEventStyle={getEventStyle}
        reveal={reveal}
      />
    </Section>
  );
}
