// apps/frontend/features/teams/components/detail/TeamBreadcrumb.tsx
import { useTranslations } from "next-intl";

import { Breadcrumb } from "@/shared/components/navigation/Breadcrumb";
import { formatTeamName } from "@/shared/utils/teamName";

interface TeamBreadcrumbProps {
  /** The team the trail ends on, or passes through when `current` is set. */
  readonly team: {
    readonly id: number;
    readonly number: number;
    readonly club: { readonly id: number; readonly name: string };
  };
  /** A page below the team, such as one of its players; a team page leaves it out. */
  readonly current?: string;
}

/**
 * The trail above a team page, and above a page below a team: a team belongs
 * to its club, so the trail continues the club's — Organizations, Clubs, the
 * club, the team — then `current` when the page shows something of the team's.
 * `Breadcrumb` makes the last item the current page.
 */
export function TeamBreadcrumb({ team, current }: TeamBreadcrumbProps) {
  const t = useTranslations("organizations");

  return (
    <Breadcrumb
      items={[
        { label: t("breadcrumb"), href: "/organizations" },
        { label: t("clubs.label"), href: "/organizations/clubs" },
        { label: team.club.name, href: `/organizations/clubs/${team.club.id}` },
        {
          label: formatTeamName(team.club.name, team.number),
          href: `/teams/${team.id}`,
        },
        ...(current === undefined ? [] : [{ label: current }]),
      ]}
    />
  );
}
