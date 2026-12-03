// src/frontend/features/organizations/committees/components/detail/CommitteeHeader.tsx
import { useTranslations } from "next-intl";

import type { CommitteeDetail } from "@/features/organizations/committees/types/Committee";
import { OrganizationHeader } from "@/features/organizations/components/detail/OrganizationHeader";
import { OrganizationLogo } from "@/features/organizations/components/OrganizationLogo";
import { useCountStat } from "@/features/organizations/hooks/useCountStat";
import { distinctOfficialName } from "@/features/organizations/utils/distinctOfficialName";
import { normalizeDepartmentCode } from "@/features/organizations/utils/normalizeDepartmentCode";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { formatCommitteeName } from "@/shared/utils/formatOrganizationName";

interface CommitteeHeaderProps {
  /** The committee, with the league its subtitle links up to. */
  readonly committee: CommitteeDetail;
  /** The departmental championships the committee runs, fetched by the page. */
  readonly championshipCount: number;
}

/**
 * Identity block at the top of a committee page. A committee is named after
 * its department, so the heading is the place name; the subtitle gives the
 * department code and, when it says something the place name does not, the
 * federation's official name, then the league's region as a link up to it.
 */
export function CommitteeHeader({
  committee,
  championshipCount,
}: CommitteeHeaderProps) {
  const t = useTranslations("organizations");
  const countStat = useCountStat();

  const placeName = committee.department.name;

  return (
    <OrganizationHeader
      name={placeName}
      mark={
        <OrganizationLogo
          folder="committees"
          name={committee.name}
          size="header"
        />
      }
      subtitle={[
        t("header.committeeKind"),
        normalizeDepartmentCode(committee.department.code),
        distinctOfficialName(formatCommitteeName(committee.name), placeName),
        // A region name breaks at its hyphens; it moves down whole.
        <span className="whitespace-nowrap">
          <TextLink href={`/organizations/leagues/${committee.league.id}`}>
            {committee.league.region.name}
          </TextLink>
        </span>,
      ]}
      stats={[
        countStat("clubs", committee.clubCount),
        countStat("championships", championshipCount),
      ]}
    />
  );
}
