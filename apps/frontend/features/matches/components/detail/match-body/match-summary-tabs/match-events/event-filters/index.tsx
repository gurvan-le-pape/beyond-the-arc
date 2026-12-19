// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-filters/index.tsx
import { useTranslations } from "next-intl";

import type { Quarter } from "@/features/matches/constants/quarter";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { Button } from "@/shared/components/primitives/Button";
import { Switch } from "@/shared/components/primitives/Switch";
import { Text } from "@/shared/components/typography/Text";
import type { EventCategory } from "@/shared/constants/eventCategories";

import { EventCategoryChips } from "./EventCategoryChips";
import { pickablePlayers } from "./pickablePlayers";
import { PlayerDropdownFilter } from "./PlayerDropdownFilter";
import { QuarterSelector } from "./QuarterSelector";

interface EventFiltersProps {
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
  /** Offers the overtime choice in the quarter selector. */
  readonly hasOvertime: boolean;
  readonly selectedQuarter: Quarter;
  readonly setSelectedQuarter: (q: Quarter) => void;
  readonly selectedCategories: ReadonlySet<EventCategory>;
  readonly toggleCategory: (category: EventCategory) => void;
  readonly showAllCategories: () => void;
  /** The match's events per filterable category. */
  readonly categoryCounts: ReadonlyMap<EventCategory, number>;
  /** Rows the timeline shows now, and rows it would show unfiltered. */
  readonly shownRows: number;
  readonly totalRows: number;
  readonly selectedPlayerIds: Set<number>;
  readonly setSelectedPlayerIds: (ids: Set<number>) => void;
  readonly latestFirst: boolean;
  readonly setLatestFirst: (b: boolean) => void;
  /** The match's events: before the box score, the players come from them. */
  readonly events: readonly MatchEvent[];
  /**
   * The match is being played: plays keep arriving, so the row count is not
   * announced as it changes, which would be every few seconds.
   */
  readonly isLive: boolean;
}

/**
 * Filter panel for the match-events timeline: the quarter, the players and
 * the order on one row, the event-kind chips below, then how many rows are
 * shown, with a way back to every kind while any is switched off.
 */
export function EventFilters({
  homeTeam,
  awayTeam,
  hasOvertime,
  selectedQuarter,
  setSelectedQuarter,
  selectedCategories,
  toggleCategory,
  showAllCategories,
  categoryCounts,
  shownRows,
  totalRows,
  selectedPlayerIds,
  setSelectedPlayerIds,
  latestFirst,
  setLatestFirst,
  events,
  isLive,
}: EventFiltersProps) {
  const t = useTranslations("matches");
  const homePlayers = pickablePlayers(homeTeam, events);
  const awayPlayers = pickablePlayers(awayTeam, events);
  // Before the first play nobody has been named: a picker with nothing to
  // pick would be a dead control.
  const hasPlayers = homePlayers.length + awayPlayers.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <QuarterSelector
          selected={selectedQuarter}
          onChange={setSelectedQuarter}
          hasOvertime={hasOvertime}
        />

        {hasPlayers && (
          <PlayerDropdownFilter
            home={{ teamName: homeTeam.teamName, players: homePlayers }}
            away={{ teamName: awayTeam.teamName, players: awayPlayers }}
            selectedPlayerIds={selectedPlayerIds}
            setSelectedPlayerIds={setSelectedPlayerIds}
          />
        )}

        <div className="ml-auto">
          <Switch
            isSelected={latestFirst}
            onChange={setLatestFirst}
            label={t("matchEvents.latestFirst")}
            size="sm"
          />
        </div>
      </div>

      <EventCategoryChips
        selected={selectedCategories}
        onToggle={toggleCategory}
        counts={categoryCounts}
      />

      <div className="flex flex-wrap items-center gap-x-1">
        <Text variant="caption" as="p" aria-live={isLive ? "off" : "polite"}>
          {t("matchEvents.shownRows", { shown: shownRows, total: totalRows })}
        </Text>
        {selectedCategories.size < categoryCounts.size && (
          <Button variant="link" size="sm" onPress={showAllCategories}>
            {t("matchEvents.showAllCategories")}
          </Button>
        )}
      </div>
    </div>
  );
}
