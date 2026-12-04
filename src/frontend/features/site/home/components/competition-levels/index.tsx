// src/frontend/features/site/home/components/competition-levels/index.tsx
import { useTranslations } from "next-intl";

import type { Stats } from "@/features/stats/types/Stats";

import { HomeListHeading } from "../HomeListHeading";
import { LevelRow } from "./LevelRow";

/**
 * The levels the site covers, top down. National competitions are not in its
 * data (the hero's eyebrow says "Regional & departmental"), so they have no
 * row.
 */
const LEVELS = ["regional", "departmental"] as const;

interface CompetitionLevelsProps {
  readonly championshipsByLevel: Stats["championshipsByLevel"];
}

/**
 * The covered competition levels, each with its championship count and a link
 * to its tab of the championships page. A level with no championships yet is
 * not linked: there is nothing behind the link.
 */
export function CompetitionLevels({
  championshipsByLevel,
}: CompetitionLevelsProps) {
  const t = useTranslations("home.levels");

  const levels = LEVELS.map((level) => {
    const championshipCount = championshipsByLevel[level];
    return {
      level,
      name: t(`${level}.name`),
      detail: t(`${level}.detail`),
      // One message, three counts — ICU picks the plural form.
      count: t("championshipCount", { count: championshipCount }),
      href: championshipCount > 0 ? `/championships?tab=${level}` : undefined,
    };
  });

  return (
    <section aria-labelledby="competition-levels-title">
      <HomeListHeading id="competition-levels-title">
        {t("sectionTitle")}
      </HomeListHeading>

      <div className="flex flex-col gap-2 px-6 pb-10">
        {levels.map((level) => (
          <LevelRow key={level.name} {...level} />
        ))}
      </div>
    </section>
  );
}
