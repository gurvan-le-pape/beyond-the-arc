// apps/frontend/features/players/components/list/PlayerCard.tsx
import { useTranslations } from "next-intl";

import type { Player } from "@/features/players/types/Player";
import { EntityBadges } from "@/shared/components/domain/EntityBadges";
import { EntityCardBody } from "@/shared/components/domain/EntityCardBody";
import {
  getLevelCardStyles,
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
 *
 * The level drives the accent colour through `getLevelCardStyles`.
 */
export function PlayerCard({ player }: PlayerCardProps) {
  const tCommon = useTranslations("common");

  const clubName = player.team.club.name;
  const category = player.team.category;
  const gender = player.team.gender;
  const level = player.team.pool.championship.level;
  const committee = player.team.club.committee;

  const config = getLevelCardStyles(level);

  const clubTeamLabel = formatTeamName(clubName, player.team.number);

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
        <EntityBadges
          onTint
          category={category}
          gender={gender}
          level={level}
        />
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
