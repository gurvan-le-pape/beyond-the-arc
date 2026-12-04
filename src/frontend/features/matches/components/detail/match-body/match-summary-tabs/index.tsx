// src/frontend/features/matches/components/detail/match-body/match-summary-tabs/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { MatchEvents } from "@/features/matches/components/detail/match-events";
import { PlayerMatchStats } from "@/features/matches/components/detail/player-match-stats";
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { groupShotEventsByPlayer } from "@/features/matches/utils/groupShotEventsByPlayer";
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@/shared/components/primitives/Tabs";

import { TeamStatsComparison } from "./TeamStatsComparison";

interface MatchSummaryTabsProps {
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
  readonly matchEvents: MatchEvent[];
  readonly periodScores: MatchDetail["periodScores"];
  readonly matchDate: Date | string;
}

/**
 * The tabbed body of the match summary page: team stats comparison, each
 * team's player stats, and the match event timeline. Owns its own tab state
 * and translations so the page stays pure composition.
 */
export function MatchSummaryTabs({
  homeTeam,
  awayTeam,
  matchEvents,
  periodScores,
  matchDate,
}: MatchSummaryTabsProps) {
  const tMatches = useTranslations("matches");
  const [tab, setTab] = useState("stats");
  // Each player's shots for the shot charts, read off the events the
  // play-by-play already receives rather than sent alongside them.
  const playerShots = useMemo(
    () => groupShotEventsByPlayer(matchEvents),
    [matchEvents],
  );

  return (
    <Tabs selectedKey={tab} onSelectionChange={setTab}>
      <TabList>
        <Tab id="stats">{tMatches("matchSummary.tabs.teamStats")}</Tab>
        <Tab id="home">{tMatches("matchSummary.tabs.homeTeam")}</Tab>
        <Tab id="away">{tMatches("matchSummary.tabs.awayTeam")}</Tab>
        <Tab id="events">{tMatches("matchSummary.tabs.matchEvents")}</Tab>
      </TabList>

      <TabPanel id="stats">
        <TeamStatsComparison
          homeStats={homeTeam.stats}
          awayStats={awayTeam.stats}
        />
      </TabPanel>

      <TabPanel id="home">
        <PlayerMatchStats
          team={homeTeam}
          isHomeTeam={true}
          opponent={awayTeam}
          playerShots={playerShots}
        />
      </TabPanel>

      <TabPanel id="away">
        <PlayerMatchStats
          team={awayTeam}
          isHomeTeam={false}
          opponent={homeTeam}
          playerShots={playerShots}
        />
      </TabPanel>

      <TabPanel id="events">
        <MatchEvents
          events={matchEvents}
          periodScores={periodScores}
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          matchDate={matchDate}
        />
      </TabPanel>
    </Tabs>
  );
}
