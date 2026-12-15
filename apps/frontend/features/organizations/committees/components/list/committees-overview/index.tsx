// apps/frontend/features/organizations/committees/components/list/committees-overview/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { ChoroplethMap } from "@/features/geography/components/ChoroplethMap";
import { FRANCE_FRAME } from "@/features/geography/constants/franceShapes";
import type { Committee } from "@/features/organizations/committees/types/Committee";
import { useMapHighlight } from "@/features/organizations/hooks/useMapHighlight";
import { DEPARTMENT_SHAPES } from "@/features/organizations/utils/departmentShapes";
import { NoMatch } from "@/shared/components/feedback/NoMatch";
import { SearchField } from "@/shared/components/forms/SearchField";
import { MapListLayout } from "@/shared/components/layout/MapListLayout";

import { CommitteeGroup } from "./CommitteeGroup";
import { useCommitteesOverview } from "./useCommitteesOverview";

interface CommitteesOverviewProps {
  readonly committees: Committee[];
  /** Each league's region name by league id, for the group headings. */
  readonly regionNames: Readonly<Record<number, string>>;
}

/**
 * The committees as a map of their departments beside a list grouped by
 * league, with a search that narrows both.
 *
 * Grouping by league replaces a league column that repeated thirteen names
 * down 96 rows, and lets the list run in columns. The map and the rows share
 * one highlight; the map is a pointer shortcut and the list is the accessible
 * half.
 */
export function CommitteesOverview({
  committees,
  regionNames,
}: CommitteesOverviewProps) {
  const t = useTranslations("organizations");
  const tCommon = useTranslations("common");
  const [query, setQuery] = useState("");
  const { highlighted, setHighlighted, rowProps } = useMapHighlight();
  const { groups, data, muted, maxClubs } = useCommitteesOverview(
    committees,
    regionNames,
    query,
  );

  return (
    <MapListLayout
      hideMapBelowLg
      controls={
        <SearchField
          label={t("committees.searchLabel")}
          placeholder={t("committees.searchPlaceholder")}
          value={query}
          onChange={(value) => {
            // A row the search removes never fires its mouse-leave.
            setHighlighted(null);
            setQuery(value);
          }}
          onClear={() => setQuery("")}
          labels={{ clear: tCommon("clearSearch") }}
        />
      }
      map={
        <>
          <ChoroplethMap
            shapes={DEPARTMENT_SHAPES}
            frame={FRANCE_FRAME}
            data={data}
            tone="departmental"
            highlighted={highlighted}
            onHighlight={setHighlighted}
            muted={muted}
          />
          <p className="mt-3 text-center text-sm text-text-secondary">
            {t("committees.mapCaption")}
          </p>
        </>
      }
    >
      {groups.length > 0 ? (
        <div className="columns-1 md:columns-2 gap-6">
          {groups.map((group) => (
            <CommitteeGroup
              key={group.leagueId}
              {...group}
              maxClubs={maxClubs}
              highlighted={highlighted}
              rowProps={rowProps}
            />
          ))}
        </div>
      ) : (
        <NoMatch>{t("committees.noMatch", { query: query.trim() })}</NoMatch>
      )}
    </MapListLayout>
  );
}
