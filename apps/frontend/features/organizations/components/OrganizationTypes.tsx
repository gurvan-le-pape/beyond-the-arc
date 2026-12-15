// apps/frontend/features/organizations/components/OrganizationTypes.tsx
import { useFormatter, useTranslations } from "next-intl";

import type { Stats } from "@/features/stats/types/Stats";
import { DestinationCard } from "@/shared/components/blocks/DestinationCard";
import { Grid } from "@/shared/components/primitives/Grid";
import { OrganizationType } from "@/shared/constants/organizationTypes";

/** The three organisation types in display order, each in its level's tone. */
const ORGANIZATION_TYPES = [
  { type: OrganizationType.LEAGUES, tone: "regional" },
  { type: OrganizationType.COMMITTEES, tone: "departmental" },
  { type: OrganizationType.CLUBS, tone: "clubs" },
] as const;

interface OrganizationTypesProps {
  /** The platform stats; only the three organisation counts are read. */
  readonly stats: Pick<Stats, "leagues" | "committees" | "clubs">;
}

/**
 * The three organisation types side by side, each a card with its count. The
 * counts come from the page's one fetch.
 */
export function OrganizationTypes({ stats }: OrganizationTypesProps) {
  const t = useTranslations("organizations");
  const format = useFormatter();

  return (
    // Three columns, unlike the entity-result grids' two: these are the three
    // fixed navigation cards (leagues / committees / clubs), not a result list.
    <Grid columns={{ base: 1, sm: 2, lg: 3 }} gap={4}>
      {ORGANIZATION_TYPES.map(({ type, tone }) => (
        <DestinationCard
          key={type}
          href={`/organizations/${type}`}
          tone={tone}
          badge={format.number(stats[type])}
          title={t(`${type}.label`)}
          description={t(`${type}.description`)}
        />
      ))}
    </Grid>
  );
}
