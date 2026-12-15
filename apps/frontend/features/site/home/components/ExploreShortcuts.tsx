// apps/frontend/features/site/home/components/ExploreShortcuts.tsx
import { useTranslations } from "next-intl";

import { DestinationCard } from "@/shared/components/blocks/DestinationCard";
import { Section } from "@/shared/components/blocks/Section";
import { Grid } from "@/shared/components/primitives/Grid";

/** The three search entry points, in display order. */
const EXPLORE_CARDS = [
  { key: "players", href: "/search?tab=players" },
  { key: "teams", href: "/search?tab=teams" },
  { key: "matches", href: "/search?tab=matches" },
] as const;

/** The three ways into the data — players, teams, matches — as linked cards. */
export function ExploreShortcuts() {
  const t = useTranslations("home.explore");

  return (
    <Section
      title={t("sectionTitle")}
      className="border-b border-divide px-6 py-10 md:px-8"
    >
      <Grid columns={{ base: 1, md: 3 }} gap={4}>
        {EXPLORE_CARDS.map((card) => (
          <DestinationCard
            key={card.href}
            href={card.href}
            tone={card.key}
            badge={t(`${card.key}.badge`)}
            title={t(`${card.key}.title`)}
            description={t(`${card.key}.desc`)}
          />
        ))}
      </Grid>
    </Section>
  );
}
