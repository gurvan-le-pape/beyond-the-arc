// src/frontend/features/players/components/detail/player-comparison/OpponentComparison.tsx
"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

import { usePlayer } from "@/features/players/api/usePlayers";
import type { Player } from "@/features/players/types/Player";
import type { PlayerDetail } from "@/features/players/types/PlayerDetail";
import { StatComparison } from "@/shared/components/blocks/stat-comparison";
import { ErrorMessage } from "@/shared/components/feedback/ErrorMessage";
import { Spinner } from "@/shared/components/feedback/Spinner";
import { createStatFormat } from "@/shared/utils/statFormat";

function labelForPlayer(p: Player) {
  return `#${p.number} ${p.name}`;
}

interface OpponentComparisonProps {
  readonly player: PlayerDetail;
  readonly opponent: Player;
}

/**
 * The page's player's per-game averages bar against the opponent's. The
 * opponent's come with their detail, fetched here, so only this side has a
 * loading and an error state.
 */
export function OpponentComparison({
  player,
  opponent,
}: OpponentComparisonProps) {
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { data, isLoading, isError, refetch } = usePlayer(opponent.id);

  const statCategories = useMemo(() => {
    const { perGame } = createStatFormat(format);
    return [
      { key: "gamesPlayed", label: tCommon("stats.gamesPlayed") },
      {
        key: "pointsPerGame",
        label: tCommon("stats.pointsPerGame"),
        format: perGame,
      },
      {
        key: "reboundsPerGame",
        label: tCommon("stats.reboundsPerGame"),
        format: perGame,
      },
      {
        key: "assistsPerGame",
        label: tCommon("stats.assistsPerGame"),
        format: perGame,
      },
      {
        key: "stealsPerGame",
        label: tCommon("stats.stealsPerGame"),
        format: perGame,
      },
      {
        key: "blocksPerGame",
        label: tCommon("stats.blocksPerGame"),
        format: perGame,
      },
      {
        key: "turnoversPerGame",
        label: tCommon("stats.turnoversPerGame"),
        format: perGame,
        lowerIsBetter: true,
      },
      {
        key: "foulsPerGame",
        label: tCommon("stats.foulsPerGame"),
        format: perGame,
        lowerIsBetter: true,
      },
    ];
  }, [tCommon, format]);

  if (isLoading) return <Spinner className="py-6" />;
  if (isError || !data) {
    return (
      <ErrorMessage
        message={tCommon("errors.fetchPlayers")}
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto animate-slide-up">
      <StatComparison
        variant="mirrored"
        sideA={player.seasonStats}
        sideB={data.seasonStats}
        labelA={labelForPlayer(player)}
        labelB={labelForPlayer(opponent)}
        config={statCategories}
      />
    </div>
  );
}
