// src/frontend/features/organizations/clubs/components/list/club-directory/index.tsx
"use client";

import { Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Suspense } from "react";

import { useClubs } from "@/features/organizations/clubs/api/useClubs";
import { useCommittees } from "@/features/organizations/committees/api/useCommittees";
import { useLeagues } from "@/features/organizations/leagues/api/useLeagues";
import { normalizeDepartmentCode } from "@/features/organizations/utils/normalizeDepartmentCode";
import { EmptyState } from "@/shared/components/feedback/EmptyState";
import { LoadingBlock } from "@/shared/components/feedback/LoadingBlock";
import { MapListLayout } from "@/shared/components/layout/MapListLayout";
import { PaginatedResults } from "@/shared/components/navigation/PaginatedResults";

import type { ClubBasic } from "../../../types/ClubBasic";
import { ClubsFilters } from "./ClubsFilters";
import { type ClubPlaces, ClubsTable } from "./ClubsTable";
import { DepartmentFilterMap } from "./DepartmentFilterMap";
import { useClubsFilterState } from "./useClubsFilterState";

function ClubDirectoryContent() {
  const tCommon = useTranslations("common");
  const tOrganizations = useTranslations("organizations");

  const { filters, set, page, pageSize, setPage, setPageSize } =
    useClubsFilterState();
  const query = useClubs({
    leagueId: filters.league,
    committeeId: filters.committee,
    search: filters.q,
    page,
    limit: pageSize,
  });

  const { data: committees = [] } = useCommittees();
  const { data: leagues = [] } = useLeagues();
  const places: ClubPlaces = {
    committees: Object.fromEntries(
      committees.map((c) => [
        c.id,
        `${normalizeDepartmentCode(c.department.code)} · ${c.department.name}`,
      ]),
    ),
    leagues: Object.fromEntries(leagues.map((l) => [l.id, l.region.name])),
  };

  const clubs: ClubBasic[] = query.data?.items ?? [];

  return (
    <MapListLayout
      hideMapBelowLg
      split="wide-list"
      controls={<ClubsFilters filters={filters} set={set} />}
      map={
        <DepartmentFilterMap
          committees={committees}
          filters={filters}
          set={set}
        />
      }
    >
      <div className="space-y-4">
        {/* Polite: a new count is read once typing settles, not per keystroke. */}
        <p
          className="text-sm font-medium text-text-secondary min-h-5"
          aria-live="polite"
        >
          {query.data &&
            tOrganizations("clubs.resultCount", { count: query.data.total })}
        </p>

        <PaginatedResults
          query={query}
          errorMessage={tCommon("errors.fetchClubs")}
          emptyState={
            <EmptyState
              icon={<Users className="w-16 h-16" />}
              title={tCommon("emptyState.clubs")}
              description={tOrganizations("clubs.tryAdjustingFilters")}
            />
          }
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          onPageChange={setPage}
          itemLabel={tOrganizations("clubs.itemLabel", {
            count: query.data?.total ?? 0,
          })}
        >
          <ClubsTable clubs={clubs} places={places} />
        </PaginatedResults>
      </div>
    </MapListLayout>
  );
}

/**
 * The directory of clubs: filters, results table and pagination.
 *
 * Takes no props and owns everything, including its own data — which is why the
 * clubs route needs no server fetch and prerenders as a static shell. The
 * filters live in the query string, and reading it needs a Suspense boundary to
 * keep the route prerendered: the shell carries the loading spinner, and the
 * directory swaps in once the search params are available.
 */
export function ClubDirectory() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <ClubDirectoryContent />
    </Suspense>
  );
}
