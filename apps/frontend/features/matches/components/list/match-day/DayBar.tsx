// apps/frontend/features/matches/components/list/match-day/DayBar.tsx
"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { useMatchDays } from "@/features/matches/api/useMatchDays";
import { Button } from "@/shared/components/primitives/Button";
import { Text } from "@/shared/components/typography/Text";
import { formatMatchDay } from "@/shared/utils/matchDate";

/** Noon keeps a plain day on its own date in the competition's zone. */
const atNoon = (date: string) => `${date}T12:00:00Z`;

interface DayBarProps {
  /** The day shown, `YYYY-MM-DD` in the competition's zone. */
  readonly date: string;
  readonly isToday: boolean;
  /** Called with another day, or `undefined` to go back to today. */
  readonly onDateChange: (date: string | undefined) => void;
}

/**
 * The day shown, with a way to the nearest match day on either side and back
 * to today. A day without matches is a step away from the last results and
 * the next tip-offs: the buttons name those days.
 */
export function DayBar({ date, isToday, onDateChange }: DayBarProps) {
  const t = useTranslations("matches.day");
  const locale = useLocale();
  const { data: days } = useMatchDays(date);
  const previous = days?.previous ?? null;
  const next = days?.next ?? null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Text variant="overline">{isToday ? t("today") : t("matchDay")}</Text>
        <Text variant="h1" as="h2" className="mt-1">
          {formatMatchDay(atNoon(date), locale)}
        </Text>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          isDisabled={!previous}
          onPress={() => previous && onDateChange(previous)}
          aria-label={
            previous
              ? t("previousDay", {
                  day: formatMatchDay(atNoon(previous), locale),
                })
              : t("noPreviousDay")
          }
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          {previous && formatMatchDay(atNoon(previous), locale)}
        </Button>
        {!isToday && (
          <Button
            variant="ghost"
            size="sm"
            onPress={() => onDateChange(undefined)}
          >
            {t("backToToday")}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          isDisabled={!next}
          onPress={() => next && onDateChange(next)}
          aria-label={
            next
              ? t("nextDay", { day: formatMatchDay(atNoon(next), locale) })
              : t("noNextDay")
          }
        >
          {next && formatMatchDay(atNoon(next), locale)}
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
