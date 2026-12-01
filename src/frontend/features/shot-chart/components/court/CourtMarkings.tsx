// src/frontend/features/shot-chart/components/court/CourtMarkings.tsx
import type { ScaleLinear } from "d3-scale";
import { arc } from "d3-shape";

import {
  ARC_Y,
  BACKBOARD_WIDTH,
  BASELINE_TO_BACKBOARD,
  BASKET_X,
  BASKET_Y,
  COURT_WIDTH,
  FREE_THROW_CIRCLE_RADIUS,
  FREE_THROW_LINE_DIST,
  FREE_THROW_LINE_WIDTH,
  HALF_COURT_HEIGHT,
  LINE_WIDTH,
  NO_CHARGE_LINE_DIST,
  NO_CHARGE_LINE_LENGTH,
  NO_CHARGE_RADIUS,
  PAINT_HEIGHT,
  PAINT_X0,
  PAINT_X1,
  RIM_RADIUS,
  THREE_PT_LINE_DIST,
  THREE_PT_RADIUS,
} from "@/features/shot-chart/constants/courtConstants";

/** The geometry every marking shares, in pixels; see `courtGeometry`. */
interface Court {
  readonly xScale: ScaleLinear<number, number>;
  readonly yScale: ScaleLinear<number, number>;
  readonly svgWidth: number;
  readonly svgHeight: number;
  /** A length in metres, in pixels. */
  readonly len: (metres: number) => number;
  /** The stroke every line takes: the court-line colour, 5 cm wide. */
  readonly line: { readonly className: string; readonly strokeWidth: number };
  readonly centerX: number;
  readonly rimY: number;
  readonly paintLeft: number;
  readonly paintRight: number;
  readonly halfCourtY: number;
  readonly baselineY: number;
}

// The lane's tick marks and block, in metres from the baseline (FIBA).
const TICK_LENGTH = 0.1;
const TICK_1_Y = 1.75;
const BLOCK_Y = TICK_1_Y + 0.85;
const BLOCK_HEIGHT = 0.4;
const TICK_2_Y = BLOCK_Y + BLOCK_HEIGHT + 0.85;
const TICK_3_Y = TICK_2_Y + 0.85;
/** The short stem from the backboard towards the rim, in metres. */
const STEM_LENGTH = 0.15;

/**
 * Everything the markings share: the scales, a metres-to-pixels length, the
 * stroke every line takes, and the positions used by more than one marking.
 *
 * @param props - the chart's scales and size
 * @returns the shared geometry, in pixels
 */
function courtGeometry({
  xScale,
  yScale,
  svgWidth,
  svgHeight,
}: CourtMarkingsProps): Court {
  const len = (metres: number) => xScale(metres) - xScale(0);
  return {
    xScale,
    yScale,
    svgWidth,
    svgHeight,
    len,
    line: {
      className: "stroke-court-line",
      strokeWidth: (LINE_WIDTH * svgWidth) / COURT_WIDTH,
    },
    centerX: xScale(BASKET_X),
    rimY: yScale(BASKET_Y),
    paintLeft: xScale(PAINT_X0),
    paintRight: xScale(PAINT_X1),
    halfCourtY: yScale(HALF_COURT_HEIGHT),
    baselineY: yScale(0),
  };
}

/**
 * A half circle of `radius` metres around the origin, opening towards the
 * half-court line; the caller translates it into place.
 *
 * @param court - the shared geometry
 * @param radius - the radius in metres
 * @returns the path's `d`
 */
function halfCircle(court: Court, radius: number) {
  return (
    arc()({
      innerRadius: court.len(radius),
      outerRadius: court.len(radius),
      startAngle: -Math.PI / 2,
      endAngle: Math.PI / 2,
    }) ?? undefined
  );
}

interface OutlineProps {
  readonly court: Court;
}

/** Boundary, half-court line, baseline, and the half of the centre circle on this side. */
function Outline({ court }: OutlineProps) {
  const { svgWidth, svgHeight, halfCourtY, baselineY, centerX, line } = court;
  const r = court.len(FREE_THROW_CIRCLE_RADIUS);
  return (
    <>
      <rect
        x={0}
        y={0}
        width={svgWidth}
        height={svgHeight}
        fill="none"
        {...line}
      />
      <line x1={0} y1={halfCourtY} x2={svgWidth} y2={halfCourtY} {...line} />
      <line x1={0} y1={baselineY} x2={svgWidth} y2={baselineY} {...line} />
      <path
        d={`M ${centerX - r},${halfCourtY} A ${r},${r} 0 0 0 ${centerX + r},${halfCourtY}`}
        fill="none"
        {...line}
      />
    </>
  );
}

interface LaneProps {
  readonly court: Court;
}

/** The paint, its tick marks and blocks, the free-throw line and its half circle. */
function Lane({ court }: LaneProps) {
  const { yScale, centerX, paintLeft, paintRight, line } = court;
  const tick = court.len(TICK_LENGTH);
  const ftY = yScale(FREE_THROW_LINE_DIST);
  const ftHalf = court.len(FREE_THROW_LINE_WIDTH / 2);
  return (
    <>
      <rect
        x={paintLeft}
        y={yScale(PAINT_HEIGHT)}
        width={paintRight - paintLeft}
        height={court.baselineY - yScale(PAINT_HEIGHT)}
        fill="none"
        {...line}
      />
      {[TICK_1_Y, TICK_2_Y, TICK_3_Y].flatMap((y) =>
        [
          [paintLeft, paintLeft - tick],
          [paintRight, paintRight + tick],
        ].map(([x1, x2]) => (
          <line
            key={`${x1}-${y}`}
            x1={x1}
            y1={yScale(y)}
            x2={x2}
            y2={yScale(y)}
            {...line}
          />
        )),
      )}
      {[paintLeft - tick, paintRight].map((x) => (
        <rect
          key={x}
          x={x}
          y={yScale(BLOCK_Y + BLOCK_HEIGHT)}
          width={tick}
          height={yScale(BLOCK_Y) - yScale(BLOCK_Y + BLOCK_HEIGHT)}
          className="fill-court-line"
        />
      ))}
      <line
        x1={centerX - ftHalf}
        x2={centerX + ftHalf}
        y1={ftY}
        y2={ftY}
        {...line}
      />
      <path
        d={halfCircle(court, FREE_THROW_CIRCLE_RADIUS)}
        transform={`translate(${centerX},${ftY})`}
        fill="none"
        {...line}
      />
    </>
  );
}

interface BasketProps {
  readonly court: Court;
}

/** Backboard, the stem to the rim, the rim, and the no-charge half circle with its two short side lines. */
function Basket({ court }: BasketProps) {
  const { xScale, yScale, centerX, rimY, line } = court;
  const backboardY = yScale(BASELINE_TO_BACKBOARD);
  const noChargeR = court.len(NO_CHARGE_RADIUS);
  return (
    <>
      <line
        x1={xScale(BASKET_X - BACKBOARD_WIDTH / 2)}
        x2={xScale(BASKET_X + BACKBOARD_WIDTH / 2)}
        y1={backboardY}
        y2={backboardY}
        {...line}
      />
      <line
        x1={centerX}
        x2={centerX}
        y1={backboardY}
        y2={yScale(BASELINE_TO_BACKBOARD + STEM_LENGTH)}
        {...line}
      />
      <circle
        cx={centerX}
        cy={rimY}
        r={court.len(RIM_RADIUS)}
        fill="none"
        {...line}
      />
      <path
        d={halfCircle(court, NO_CHARGE_RADIUS)}
        transform={`translate(${centerX},${rimY})`}
        fill="none"
        {...line}
      />
      {[centerX - noChargeR, centerX + noChargeR].map((x) => (
        <line
          key={x}
          x1={x}
          x2={x}
          y1={yScale(NO_CHARGE_LINE_DIST)}
          y2={yScale(NO_CHARGE_LINE_DIST + NO_CHARGE_LINE_LENGTH)}
          {...line}
        />
      ))}
    </>
  );
}

interface ThreePointLineProps {
  readonly court: Court;
}

/** The three-point arc and its straight corner lines down to the baseline. */
function ThreePointLine({ court }: ThreePointLineProps) {
  const { xScale, yScale, line } = court;
  const r = court.len(THREE_PT_RADIUS);
  const left = xScale(THREE_PT_LINE_DIST);
  const right = xScale(COURT_WIDTH - THREE_PT_LINE_DIST);
  const arcStartY = yScale(ARC_Y);
  return (
    <>
      <path
        d={`M ${left},${arcStartY} A ${r},${r} 0 0 1 ${right},${arcStartY}`}
        fill="none"
        {...line}
      />
      {[left, right].map((x) => (
        <line
          key={x}
          x1={x}
          x2={x}
          y1={court.baselineY}
          y2={arcStartY}
          {...line}
        />
      ))}
    </>
  );
}

interface CourtMarkingsProps {
  /** Court metres across to pixels. */
  readonly xScale: ScaleLinear<number, number>;
  /** Court metres from the baseline to pixels, the baseline at the bottom. */
  readonly yScale: ScaleLinear<number, number>;
  readonly svgWidth: number;
  readonly svgHeight: number;
}

/**
 * The lines of a FIBA half court: boundary, paint and its ticks, basket, free
 * throw, no-charge arc, centre circle and three-point line.
 *
 * Every position is written in court metres (`../../constants`) and turned
 * into pixels through the chart's scales; a length is the scaled distance
 * from 0. Lines are 5 cm wide at any chart size.
 *
 * Drawn after a chart's overlay, so that the lines stay on top of the shots.
 */
export function CourtMarkings(props: CourtMarkingsProps) {
  const court = courtGeometry(props);
  return (
    <>
      <Outline court={court} />
      <Lane court={court} />
      <Basket court={court} />
      <ThreePointLine court={court} />
    </>
  );
}
