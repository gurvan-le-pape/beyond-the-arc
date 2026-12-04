// src/frontend/features/site/home/components/explore-shortcuts/index.tsx
import { useTranslations } from "next-intl";

import { Grid } from "@/shared/components/primitives/Grid";

import { HomeListHeading } from "../HomeListHeading";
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
    <section aria-labelledby="explore-shortcuts-title">
      <HomeListHeading id="explore-shortcuts-title" divided>
        {t("sectionTitle")}
      </HomeListHeading>

      <div className="border-b border-divide">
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
    </section>
  );
}
