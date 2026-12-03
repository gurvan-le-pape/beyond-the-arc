// src/frontend/features/organizations/clubs/components/detail/ClubHeader.tsx
import { useTranslations } from "next-intl";

import type { ClubDetailed } from "@/features/organizations/clubs/types/ClubDetailed";
import { OrganizationHeader } from "@/features/organizations/components/detail/OrganizationHeader";
import { useCountStat } from "@/features/organizations/hooks/useCountStat";
import { ClubMark } from "@/shared/components/domain/ClubMark";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { formatRecord } from "@/shared/utils/formatRecord";

interface ClubHeaderProps {
  readonly club: ClubDetailed;
}

/**
 * Identity block at the top of a club page: the club's mark and name, its
 * town and its committee, and three figures across all its teams — how many there are, how many
 * championships they enter, and their combined win–loss record.
 */
export function ClubHeader({ club }: ClubHeaderProps) {
  const t = useTranslations("organizations");
  const countStat = useCountStat();

  const championshipCount = new Set(
    club.teams.map((team) => team.pool.championship.id),
  ).size;
  const record = club.teams.reduce(
    (sum, { standing }) => ({
      gamesWon: sum.gamesWon + standing.gamesWon,
      gamesLost: sum.gamesLost + standing.gamesLost,
      gamesForfeited: sum.gamesForfeited + standing.gamesForfeited,
    }),
    { gamesWon: 0, gamesLost: 0, gamesForfeited: 0 },
  );

  return (
    <OrganizationHeader
      name={club.name}
      mark={<ClubMark clubName={club.name} size="2xl" />}
      subtitle={[
        club.city,
        club.zipCode,
        // A department name breaks at its hyphens; it moves down whole.
        <span className="whitespace-nowrap">
          <TextLink href={`/organizations/committees/${club.committee.id}`}>
            {club.committee.department.name}
          </TextLink>
        </span>,
      ]}
      stats={[
        countStat("teams", club.teams.length),
        countStat("championships", championshipCount),
        {
          value: formatRecord(record),
          label: t("header.record"),
        },
      ]}
    />
  );
}
