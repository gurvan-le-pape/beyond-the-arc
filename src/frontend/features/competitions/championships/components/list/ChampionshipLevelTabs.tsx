// src/frontend/features/competitions/championships/components/list/ChampionshipLevelTabs.tsx
"use client";

import { useTranslations } from "next-intl";

import { QueryTabs } from "@/shared/components/navigation/QueryTabs";
import { TabPanel } from "@/shared/components/primitives/Tabs";
import { CompetitionLevel } from "@/shared/constants/competition-levels";

import { ChampionshipsOverview } from "./championships-overview";

/**
 * The championships page's one tab per competition level: regional and
 * departmental, the two levels the import holds. Client-side because the tab
 * state lives in the URL and each tab fetches through TanStack Query — the
 * page itself stays a server component so it can export `generateMetadata`.
 */
export function ChampionshipLevelTabs() {
  const tCommon = useTranslations("common");

  const tabs = [
    {
      value: CompetitionLevel.REGIONAL,
      label: tCommon("competition.levels.regional"),
    },
    {
      value: CompetitionLevel.DEPARTMENTAL,
      label: tCommon("competition.levels.departmental"),
    },
  ];

  return (
    <QueryTabs tabs={tabs}>
      <TabPanel id={CompetitionLevel.REGIONAL}>
        <ChampionshipsOverview level={CompetitionLevel.REGIONAL} />
      </TabPanel>
      <TabPanel id={CompetitionLevel.DEPARTMENTAL}>
        <ChampionshipsOverview level={CompetitionLevel.DEPARTMENTAL} />
      </TabPanel>
    </QueryTabs>
  );
}
