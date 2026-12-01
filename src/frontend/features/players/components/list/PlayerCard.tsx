// src/frontend/features/players/components/list/PlayerCard.tsx
import { useTranslations } from "next-intl";

import type { Player } from "@/features/players/types/Player";
import { EntityCardBadges } from "@/shared/components/domain/EntityCardBadges";
import { EntityCardBody } from "@/shared/components/domain/EntityCardBody";
import {
  getLevelConfig,
  ListEntityCard,
} from "@/shared/components/domain/ListEntityCard";
import { Text } from "@/shared/components/typography/Text";
import { cn } from "@/shared/utils/cn";
import { formatTeamName } from "@/shared/utils/teamName";

interface PlayerCardProps {
  readonly player: Player;
}

/**
 * One player in a list: club and team number as the header, name and jersey
 * number in the body, category/gender/level as badges, linking to the detail
 * page.
 *
 * **Tolerates a player with no team.** Every path through `player.team` is
 * optional-chained and falls back to a translated "not available" label,
 * because list responses do not always carry the nested club and championship.
 * `PlayerHeader` reads the same `Player` type without chaining and requires
 * the fully hydrated detail shape — the two disagree deliberately, and feeding
 * this component's data to that one throws.
 *
 * The level drives the accent colour through `getLevelConfig`, so a player whose
 * team has no championship renders in the neutral default rather than failing.
 */
export function PlayerCard({ player }: PlayerCardProps) {
  const tCommon = useTranslations("common");

  const clubName = player.team.club.name;
  const category = player.team.category;
  const gender = player.team.gender;
  const level = player.team.pool.championship.level;
  const committee = player.team.club.committee;

  const config = getLevelConfig(level);

  const clubTeamLabel =
    formatTeamName(clubName, player.team.number) || tCommon("notAvailable");

  return (
    <ListEntityCard
      href={`/players/${player.id}`}
      ariaLabel={tCommon("player.seePlayer", { name: player.name })}
      level={level}
      headerLeft={
        <Text
          variant="label"
          className={cn("truncate font-semibold", config.text)}
        >
          {clubTeamLabel}
        </Text>
      }
      badges={
        <EntityCardBadges category={category} gender={gender} level={level} />
      }
    >
      <EntityCardBody
        title={player.name}
        committee={committee}
        number={player.number}
        level={level}
      />
    </ListEntityCard>
  );
}
