// src/frontend/features/organizations/leagues/components/detail/LeagueHeader.tsx
import { useTranslations } from "next-intl";

import { OrganizationHeader } from "@/features/organizations/components/detail/OrganizationHeader";
import { OrganizationLogo } from "@/features/organizations/components/OrganizationLogo";
import { useCountStat } from "@/features/organizations/hooks/useCountStat";
import type { League } from "@/features/organizations/leagues/types/League";
import { distinctOfficialName } from "@/features/organizations/utils/distinctOfficialName";
import { formatLeagueName } from "@/shared/utils/formatOrganizationName";

interface LeagueHeaderProps {
  readonly league: League;
  /** The regional championships the league runs, fetched by the page. */
  readonly championshipCount: number;
}

/**
 * Identity block at the top of a league page. A league is named after its
 * region, so the heading is the place name; the subtitle gives the region
 * code and, when it says something the place name does not, the federation's
 * official name.
 */
export function LeagueHeader({ league, championshipCount }: LeagueHeaderProps) {
  const t = useTranslations("organizations");
  const countStat = useCountStat();

  const placeName = league.region.name;

  return (
    <OrganizationHeader
      name={placeName}
      mark={
        <OrganizationLogo folder="leagues" name={league.name} size="header" />
      }
      subtitle={[
        t("header.leagueKind"),
        league.region.code,
        distinctOfficialName(formatLeagueName(league.name), placeName),
      ]}
      stats={[
        countStat("committees", league.committeeCount),
        countStat("clubs", league.clubCount),
        countStat("championships", championshipCount),
      ]}
    />
  );
}
