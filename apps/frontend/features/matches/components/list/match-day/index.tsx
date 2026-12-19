// apps/frontend/features/matches/components/list/match-day/index.tsx
"use client";

import { CalendarX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Suspense, useState } from "react";

import { useMatchDay } from "@/features/matches/api/useMatchDay";
import { useCompetitionToday } from "@/features/matches/hooks/useCompetitionToday";
import { useMatchDayFilterState } from "@/features/matches/hooks/useMatchDayFilterState";
import { EmptyState } from "@/shared/components/feedback/EmptyState";
import { LoadingBlock } from "@/shared/components/feedback/LoadingBlock";
import { PaginatedResults } from "@/shared/components/navigation/PaginatedResults";

import { ChampionshipSection } from "./ChampionshipSection";
import { DayBar } from "./DayBar";
import { MatchDayFilters } from "./MatchDayFilters";

/**
 * One competition day's matches, today unless the URL names another day,
 * grouped by championship, most prominent first, a page of championships at a
 * time. While a match on the page is being played, the page asks for it again
 * every 5 seconds, so its score moves (`matchesQueries.day`).
 *
 * Today is read in the browser, so a cached page never shows yesterday: until
 * then nothing is asked for. The day and filters live in the query string, and
 * reading it needs a Suspense boundary to keep the route prerendered: the
 * shell carries the loading spinner.
 */
function MatchDayContent() {
  const t = useTranslations("matches");
  const today = useCompetitionToday();
  const { filters, set, page, pageSize, setPage, setPageSize, reset } =
    useMatchDayFilterState();
  const [expandedMatchIds, setExpandedMatchIds] = useState<number[]>([]);

  const date = filters.date ?? today;
  const query = useMatchDay(
    {
      date: date ?? "",
      category: filters.category,
      gender: filters.gender,
      level: filters.level,
      committeeId: filters.committee,
      leagueId: filters.league,
      page,
      limit: pageSize,
    },
    { enabled: date !== null },
  );

  const toggleExpand = (matchId: number) =>
    setExpandedMatchIds((ids) =>
      ids.includes(matchId)
        ? ids.filter((id) => id !== matchId)
        : [...ids, matchId],
    );

  if (date === null) return null;

  return (
    <div className="space-y-6">
      <DayBar
        date={date}
        isToday={date === today}
        onDateChange={(day) => set({ date: day === today ? undefined : day })}
      />
      <MatchDayFilters filters={filters} set={set} onReset={reset} />
      <PaginatedResults
        query={query}
        errorMessage={t("day.fetchError")}
        emptyState={
          <EmptyState
            icon={<CalendarX className="h-16 w-16" />}
            title={t("day.noMatches")}
            description={t("day.noMatchesHint")}
          />
        }
        pageSize={pageSize}
        onPageSizeChange={setPageSize}
        onPageChange={setPage}
        itemLabel={t("day.championships", { count: query.data?.total ?? 0 })}
      >
        <div className="space-y-4">
          {query.data?.items.map((group) => (
            <ChampionshipSection
              key={group.championship.id}
              group={group}
              expandedMatchIds={expandedMatchIds}
              onToggleExpand={toggleExpand}
            />
          ))}
        </div>
      </PaginatedResults>
    </div>
  );
}

/** The day's matches, behind the boundary its query-string state needs. */
export function MatchDay() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <MatchDayContent />
    </Suspense>
  );
}
