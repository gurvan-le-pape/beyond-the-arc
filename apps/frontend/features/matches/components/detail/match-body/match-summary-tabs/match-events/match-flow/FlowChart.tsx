// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/FlowChart.tsx
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type MouseEvent, useId, useState } from "react";

import { usePeriodLabel } from "@/features/matches/hooks/usePeriodLabel";
import { nameInRole } from "@/features/matches/utils/eventDescription";
import { formatClock } from "@/features/matches/utils/formatClock";
import { Button } from "@/shared/components/primitives/Button";
import { Role } from "@/shared/constants/roles";
import { cn } from "@/shared/utils/cn";

import type { Play } from "../plays";
import { SIDE_CHUNKS, SIDE_TONE, type TeamNames } from "../sides";
import {
  flowGeometry,
  nearestPoint,
  stepPicked,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from "./flowGeometry";
import type { MarginPoint, PeriodEnd } from "./matchFlow";

interface FlowChartProps {
  /** The margin after each scoring play, in match order. */
  readonly points: readonly MarginPoint[];
  /** Each period's buzzer, in period order; the last one ends the time axis. */
  readonly periodEnds: readonly PeriodEnd[];
  /** Each side's team name. */
  readonly teamNames: TeamNames;
  /** Called with the play the reader asked to go to. */
  readonly onGoTo: (play: Play) => void;
  /**
   * For a match being played, the game second of its latest event: the line
   * stops there, at a "now" line, short of the axis's end.
   */
  readonly until?: number;
}

/**
 * The score margin over the match, as a step line: above the zero line while
 * the home side leads, below while the away side does, each half filled in
 * its side's tone. Dashed lines split the periods.
 *
 * The plot is one slider over the match's baskets. Picking a basket and going
 * to it are two steps, so the chart stays in view while the reader looks for
 * the right one:
 *
 * - pointing at the plot previews the nearest basket with a guide line, and
 *   writes it under the chart while none is picked;
 * - a click or tap picks the nearest basket and focuses the plot, and the
 *   arrow keys, Home and End then step from it;
 * - "Go to play", Enter or Space scroll to the picked play in the list below.
 */
export function FlowChart({
  points,
  periodEnds,
  teamNames,
  onGoTo,
  until,
}: FlowChartProps) {
  const t = useTranslations("matches.matchEvents");
  const periodAbbr = usePeriodLabel().short;
  const clipId = useId();
  const helpId = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  const { duration, x, y, vx, ticks, periods, line, area } = flowGeometry(
    points,
    periodEnds,
    until,
  );

  const describe = (index: number) => {
    const point = points[index];
    if (!point) return "";
    const { play } = point;
    const clock = formatClock(play.lead.secondsLeft);
    return t("flowPoint", {
      period: periodAbbr(play.period),
      clock,
      home: play.homeScore,
      away: play.awayScore,
      who: (play.scorer && nameInRole(play.scorer, Role.SHOOTER)) ?? "none",
    });
  };

  const nearest = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return nearestPoint(
      points,
      ((event.clientX - box.left) / box.width) * duration,
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = stepPicked(event.key, picked, points.length);
    if (move !== null) {
      event.preventDefault();
      setPicked(move);
    } else if (
      (event.key === "Enter" || event.key === " ") &&
      picked !== null
    ) {
      event.preventDefault();
      const point = points[picked];
      if (point) onGoTo(point.play);
    }
  };

  if (points.length === 0) return null;
  const pickedPoint = picked === null ? null : points[picked];
  const pickedSide = pickedPoint?.play.scoringSide ?? "away";
  const hoveredPoint = hovered === null ? null : points[hovered];
  const readout = picked ?? hovered;

  return (
    <figure className="rounded-xl border border-divide surface-raised px-3 pt-3 pb-2">
      <figcaption>
        <p className="text-sm font-semibold text-text-heading">
          {t("flowTitle")}
        </p>
        <p className="text-xs text-text-secondary">
          {t.rich("flowLegend", {
            home: teamNames.home,
            away: teamNames.away,
            ...SIDE_CHUNKS,
          })}
        </p>
      </figcaption>

      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)] grid-rows-[1.25rem_9rem] sm:grid-rows-[1.25rem_11rem] mt-2 text-2xs text-text-secondary tabular-nums">
        <span />
        <div aria-hidden="true" className="relative">
          {periods.map(({ period, start, end }) => (
            <span
              key={period}
              className="absolute top-0 -translate-x-1/2"
              style={{
                left: `${(x(start) + x(end)) / 2}%`,
              }}
            >
              {periodAbbr(period)}
            </span>
          ))}
        </div>

        <div aria-hidden="true" className="relative">
          {ticks.flatMap((tick) => [
            <span
              key={`h${tick}`}
              className={cn(
                "absolute right-1 -translate-y-1/2",
                SIDE_TONE.home.ink,
              )}
              style={{ top: `${y(tick)}%` }}
            >
              +{tick}
            </span>,
            <span
              key={`a${tick}`}
              className={cn(
                "absolute right-1 -translate-y-1/2",
                SIDE_TONE.away.ink,
              )}
              style={{ top: `${y(-tick)}%` }}
            >
              +{tick}
            </span>,
          ])}
        </div>

        <div className="relative">
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
          >
            <defs>
              <clipPath id={`${clipId}-above`}>
                <rect width={VIEW_WIDTH} height={y(0)} />
              </clipPath>
              <clipPath id={`${clipId}-below`}>
                <rect y={y(0)} width={VIEW_WIDTH} height={VIEW_HEIGHT} />
              </clipPath>
            </defs>
            {ticks.flatMap((tick) =>
              [tick, -tick].map((margin) => (
                <line
                  key={margin}
                  x1={0}
                  x2={VIEW_WIDTH}
                  y1={y(margin)}
                  y2={y(margin)}
                  className="stroke-divide/60"
                  vectorEffect="non-scaling-stroke"
                />
              )),
            )}
            {periods.slice(1).map(({ period, start }) => {
              const at = vx(start);
              return (
                <line
                  key={period}
                  x1={at}
                  x2={at}
                  y1={0}
                  y2={VIEW_HEIGHT}
                  className="stroke-divide"
                  strokeDasharray="3 3"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            <path
              d={area}
              clipPath={`url(#${clipId}-above)`}
              className="fill-solid-home/20"
            />
            <path
              d={area}
              clipPath={`url(#${clipId}-below)`}
              className="fill-solid-away/20"
            />
            <line
              x1={0}
              x2={VIEW_WIDTH}
              y1={y(0)}
              y2={y(0)}
              className="stroke-text-secondary"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={line}
              fill="none"
              strokeWidth={1.5}
              strokeLinejoin="round"
              className="stroke-text-emphasis"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          {until !== undefined && (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 w-0.5 bg-solid-error"
              style={{ left: `${x(until)}%` }}
            />
          )}

          {hoveredPoint && hovered !== picked && (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 w-px bg-text-secondary/50"
              style={{ left: `${x(hoveredPoint.seconds)}%` }}
            />
          )}

          {pickedPoint && (
            <span aria-hidden="true">
              <span
                className="absolute inset-y-0 w-px bg-text-secondary"
                style={{ left: `${x(pickedPoint.seconds)}%` }}
              />
              <span
                className={cn(
                  "absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 surface-raised",
                  pickedSide === "home"
                    ? "border-solid-home"
                    : "border-solid-away",
                )}
                style={{
                  left: `${x(pickedPoint.seconds)}%`,
                  top: `${y(pickedPoint.margin)}%`,
                }}
              />
            </span>
          )}

          {/* Last, so it lies over the drawing and takes the pointer. */}
          <div
            role="slider"
            tabIndex={0}
            aria-label={t("flowTitle")}
            aria-describedby={helpId}
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={(picked ?? points.length - 1) + 1}
            aria-valuetext={describe(picked ?? points.length - 1)}
            onPointerMove={(event) => setHovered(nearest(event))}
            onPointerLeave={() => setHovered(null)}
            onClick={(event) => setPicked(nearest(event))}
            onKeyDown={onKeyDown}
            className="absolute inset-0 cursor-crosshair touch-pan-y rounded-md focus-ring"
          />
        </div>
      </div>

      <div className="flex min-h-7 items-center justify-between gap-3 mt-1">
        <p
          aria-hidden="true"
          className="min-w-0 text-xs font-medium text-text-emphasis tabular-nums truncate"
        >
          {readout !== null && describe(readout)}
        </p>
        {pickedPoint && (
          <Button
            variant="link"
            size="sm"
            className="shrink-0"
            onPress={() => onGoTo(pickedPoint.play)}
          >
            {t("goToPlay")}
            <span aria-hidden="true"> ↓</span>
          </Button>
        )}
      </div>
      <p id={helpId} className="text-xs text-text-secondary">
        {t("flowHelp")}
      </p>
    </figure>
  );
}
