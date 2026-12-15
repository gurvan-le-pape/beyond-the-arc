// apps/frontend/features/site/home/components/competition-levels/index.tsx
import { useTranslations } from "next-intl";

import type { Stats } from "@/features/stats/types/Stats";
import { Section } from "@/shared/components/blocks/Section";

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
    <Section title={t("sectionTitle")} className="px-6 py-10 md:px-8">
      <div className="flex flex-col gap-2">
        {levels.map((level) => (
          <LevelRow key={level.name} {...level} />
        ))}
      </div>
    </Section>
  );
}
