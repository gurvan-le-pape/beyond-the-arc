// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/player-match-stats/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type {
  MatchTeam,
  MatchTeamWithStats,
} from "@/features/matches/types/MatchTeam";
import { ShotModal } from "@/features/shot-chart/components/variants/ShotModal";
import { Section } from "@/shared/components/blocks/Section";
import { Matchup } from "@/shared/components/domain/matches/Matchup";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { DataTable } from "@/shared/components/table/DataTable";
import { Text } from "@/shared/components/typography/Text";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import type { NamedEntity } from "@/shared/types/NamedEntity";
import type { ShotEvent } from "@/shared/types/ShotEvent";

import { usePlayerStatColumns } from "./usePlayerStatColumns";

interface PlayerMatchStatsProps {
  readonly team: MatchTeamWithStats;
  readonly isHomeTeam: boolean;
  readonly opponent: MatchTeam;
  readonly playerShots: Record<number, ShotEvent[]>;
}

/**
 * A team's per-player match stats table with a shot-chart modal. Owns the
 * selected-player modal state; the column definitions live in
 * usePlayerStatColumns.
 */
export function PlayerMatchStats({
  team,
  isHomeTeam,
  opponent,
  playerShots,
}: PlayerMatchStatsProps) {
  const [modalPlayer, setModalPlayer] = useState<NamedEntity | null>(null);
  const tCommon = useTranslations("common");
  const tMatches = useTranslations("matches");

  const columns = usePlayerStatColumns(setModalPlayer);

  const sortedPlayers = [...team.players].sort(
    (a, b) => a.player.number - b.player.number,
  );

  return (
    <Section
      title={
        <span>
          {/* A link, not a button with router.push — the team page is a place,
              so it gets an href, a status-bar URL and open-in-new-tab. */}
          <TextLink
            href={`/teams/${team.teamId}`}
            variant="plain"
            ariaLabel={tMatches("playerMatchStats.viewTeam", {
              team: team.teamName,
            })}
          >
            {team.teamName}
          </TextLink>{" "}
          <Text variant="body" as="span">
            (
            {isHomeTeam
              ? tMatches("playerMatchStats.home")
              : tMatches("playerMatchStats.away")}
            )
          </Text>
        </span>
      }
    >
      <DataTable
        columns={columns}
        rows={sortedPlayers}
        getRowKey={(playerWithStats) => playerWithStats.player.number}
        stickyLead
        density="compact"
        wrap={false}
        emptyMessage={tCommon("emptyState.players")}
      />

      <ShotModal
        open={modalPlayer !== null}
        player={modalPlayer}
        onClose={() => setModalPlayer(null)}
        shots={modalPlayer ? (playerShots[modalPlayer.id] ?? []) : []}
        header={
          <Matchup
            home={isHomeTeam ? team : opponent}
            away={isHomeTeam ? opponent : team}
            // Only a completed match has player stats to open a chart from.
            status={MatchStatus.COMPLETED}
            size="line"
          />
        }
      />
    </Section>
  );
}
