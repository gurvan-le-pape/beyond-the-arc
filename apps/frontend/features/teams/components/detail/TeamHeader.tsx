// apps/frontend/features/teams/components/detail/TeamHeader.tsx
import { ClubMarkLink } from "@/shared/components/domain/ClubMarkLink";
import { EntityHeader } from "@/shared/components/domain/EntityHeader";
import { formatTeamName } from "@/shared/utils/teamName";

import type { Team } from "../../types/Team";

interface TeamHeaderProps {
  readonly team: Team;
}

/**
 * Identity block at the top of a team detail page: club mark, team name, the
 * team's badges, and a link to its pool's standings.
 */
export function TeamHeader({ team }: TeamHeaderProps) {
  const club = team.club;

  return (
    <EntityHeader
      visual={<ClubMarkLink clubId={club.id} clubName={club.name} />}
      title={formatTeamName(club.name, team.number)}
      category={team.category}
      gender={team.gender}
      pool={team.pool}
    />
  );
}
