// src/frontend/features/site/home/components/explore-shortcuts/index.tsx
import { useTranslations } from "next-intl";

import { Section } from "@/shared/components/blocks/Section";
import { Grid } from "@/shared/components/primitives/Grid";

import { ExploreCard } from "./ExploreCard";

/** The three search entry points, in display order. */
const EXPLORE_CARDS = [
  { key: "players", href: "/search?tab=players", badgeVariant: "players" },
  { key: "teams", href: "/search?tab=teams", badgeVariant: "teams" },
  { key: "matches", href: "/search?tab=matches", badgeVariant: "matches" },
] as const;

/** The three ways into the data — players, teams, matches — as linked cards. */
export function ExploreShortcuts() {
  const t = useTranslations("home.explore");

  return (
    <Section
      title={t("sectionTitle")}
      className="border-b border-divide px-6 py-10 md:px-8"
    >
      <div className="overflow-hidden rounded-xl border border-divide">
        <Grid columns={{ base: 1, md: 3 }} divided>
          {EXPLORE_CARDS.map((card) => (
            <ExploreCard
              key={card.href}
              href={card.href}
              badgeVariant={card.badgeVariant}
              badge={t(`${card.key}.badge`)}
              title={t(`${card.key}.title`)}
              desc={t(`${card.key}.desc`)}
            />
          ))}
        </Grid>
      </div>
    </Section>
  );
}
