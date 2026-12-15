// apps/frontend/features/organizations/committees/components/list/committees-overview/useCommitteesOverview.ts
import { useFormatter, useTranslations } from "next-intl";

import type { ChoroplethDatum } from "@/features/geography/components/ChoroplethMap";
import type { Committee } from "@/features/organizations/committees/types/Committee";
import {
  compareDepartments,
  departmentCode,
  matchesDepartment,
} from "@/features/organizations/utils/organiser";
import { normalizeString } from "@/shared/utils/normalizeString";

/**
 * What the committees overview draws for a search: the matching committees
 * grouped by league, the map's data, and the departments the search left out.
 *
 * Map data is keyed by the department number as shown, the same key the rows
 * highlight with.
 *
 * @param committees - every committee, in any order
 * @param regionNames - each league's region name by league id
 * @param query - the search as typed; folded for case and accents here
 * @returns the visible groups in region order, the map data and muted
 *   departments, and the largest club count, which fills a bar
 */
export function useCommitteesOverview(
  committees: Committee[],
  regionNames: Readonly<Record<number, string>>,
  query: string,
) {
  const t = useTranslations("organizations");
  const format = useFormatter();

  const folded = normalizeString(query.trim());
  const visible = [...committees]
    .sort((a, b) => compareDepartments(departmentCode(a), departmentCode(b)))
    .filter(
      (committee) =>
        !folded ||
        matchesDepartment(
          { code: departmentCode(committee), name: committee.department.name },
          folded,
        ),
    );

  const groups = Object.entries(regionNames)
    .map(([id, regionName]) => ({
      leagueId: Number(id),
      regionName,
      committees: visible.filter((c) => c.leagueId === Number(id)),
    }))
    .filter((group) => group.committees.length > 0)
    .sort((a, b) => a.regionName.localeCompare(b.regionName));

  const data: Record<string, ChoroplethDatum> = Object.fromEntries(
    committees.map((c) => [
      departmentCode(c),
      {
        value: c.clubCount,
        href: `/organizations/committees/${c.id}`,
        label: `${c.department.name} (${departmentCode(c)}), ${format.number(c.clubCount)} ${t("header.clubs", { count: c.clubCount })}`,
      },
    ]),
  );

  const visibleCodes = new Set(visible.map(departmentCode));
  const muted = folded
    ? new Set(
        committees
          .map(departmentCode)
          .filter((code) => !visibleCodes.has(code)),
      )
    : undefined;

  return {
    groups,
    data,
    muted,
    maxClubs: Math.max(0, ...committees.map((c) => c.clubCount)),
  };
}
