// src/frontend/features/players/components/detail/PlayerHeader.tsx
import { getTranslations } from "next-intl/server";

import { ClubMarkLink } from "@/shared/components/domain/ClubMarkLink";
import {
  EntityHeader,
  type EntityHeaderStat,
} from "@/shared/components/domain/EntityHeader";
import { Badge } from "@/shared/components/primitives/Badge";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { ageInYears } from "@/shared/utils/ageInYears";
import { positionVariant } from "@/shared/utils/positionVariant";
import { formatTeamName } from "@/shared/utils/teamName";

import type { Player } from "../../types/Player";
import { PlayerAvatar } from "../PlayerAvatar";

interface PlayerHeaderProps {
  readonly player: Player;
}

/**
 * Identity block at the top of a player detail page: avatar, name, the team's
 * badges and the player's position, links to the team and its pool's standings,
 * the club mark, and a band with age, height and weight.
 *
 * An **async server component**: it awaits its own translations, so it cannot be
 * rendered inside a client boundary.
 */
export async function PlayerHeader({ player }: PlayerHeaderProps) {
  const tCommon = await getTranslations("common");
  const tPlayers = await getTranslations("players");

  const { name, number, position, heightCm, weightKg, birthdate, team } =
    player;
  const club = team.club;
  const teamName = formatTeamName(club.name, team.number);

  const age = ageInYears(birthdate, new Date());

  const stats: EntityHeaderStat[] = [
    // age >= 0 rather than a truthiness check: a player in their first year
    // has age 0, which would otherwise drop the stat entirely.
    ...(age >= 0
      ? [
          {
            value: tPlayers("playerDetail.age", { age }),
            label: tPlayers("playerDetail.ageLabel"),
          },
        ]
      : []),
    ...(heightCm
      ? [
          {
            value: tPlayers("playerDetail.height", { heightCm }),
            label: tPlayers("playerDetail.heightLabel"),
          },
        ]
      : []),
    ...(weightKg
      ? [
          {
            value: tPlayers("playerDetail.weight", { weightKg }),
            label: tPlayers("playerDetail.weightLabel"),
          },
        ]
      : []),
  ];

  return (
    <EntityHeader
      visual={<PlayerAvatar name={name} number={number} size="lg" />}
      title={name}
      category={team.category}
      gender={team.gender}
      pool={team.pool}
      extraBadges={
        <Badge variant={positionVariant(position)} size="sm">
          {tCommon(`positions.${position}`)}
        </Badge>
      }
      subtitle={
        <TextLink
          href={`/teams/${player.teamId}`}
          variant="plain"
          ariaLabel={tCommon("team.seeTeam", { name: teamName })}
        >
          {teamName}
        </TextLink>
      }
      aside={<ClubMarkLink clubId={club.id} clubName={club.name} />}
      stats={stats}
    />
  );
}
