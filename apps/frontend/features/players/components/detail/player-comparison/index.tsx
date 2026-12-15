// apps/frontend/features/players/components/detail/player-comparison/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import type { Player } from "@/features/players/types/Player";
import type { PlayerDetail } from "@/features/players/types/PlayerDetail";
import { Section } from "@/shared/components/blocks/Section";

import { OpponentComparison } from "./OpponentComparison";
import { OpponentPicker } from "./OpponentPicker";

interface PlayerComparisonProps {
  readonly player: PlayerDetail;
}

/**
 * Season comparison between the page's player and one the reader picks: a
 * search box, then the two players' per-game averages bar against bar.
 *
 * The page's player is already named by the page header, and both players are
 * named in the comparison's own legend, so the widget does not introduce
 * either one again.
 */
export function PlayerComparison({ player }: PlayerComparisonProps) {
  const tPlayers = useTranslations("players");
  const [opponent, setOpponent] = useState<Player | null>(null);

  return (
    <Section title={tPlayers("playerDetail.compareTitle")}>
      <div className="max-w-sm">
        <OpponentPicker
          excludeId={player.id}
          gender={player.team.gender}
          category={player.team.category}
          selectedPlayer={opponent}
          onSelect={setOpponent}
          onClear={() => setOpponent(null)}
        />
      </div>

      <div className="mt-5">
        {opponent && <OpponentComparison player={player} opponent={opponent} />}
      </div>
    </Section>
  );
}
