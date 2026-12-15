// apps/frontend/features/shot-chart/components/court/CourtMarkings.spec.tsx
import { render } from "@testing-library/react";
import { scaleLinear } from "d3-scale";
import { describe, expect, it } from "vitest";

import {
  COURT_WIDTH,
  HALF_COURT_HEIGHT,
  PAINT_HEIGHT,
  PAINT_X0,
  THREE_PT_LINE_DIST,
} from "@/features/shot-chart/constants/courtConstants";

import { CourtMarkings } from "./CourtMarkings";

const WIDTH = 300;
const HEIGHT = (WIDTH * HALF_COURT_HEIGHT) / COURT_WIDTH;
const xScale = scaleLinear().domain([0, COURT_WIDTH]).range([0, WIDTH]);
const yScale = scaleLinear().domain([0, HALF_COURT_HEIGHT]).range([HEIGHT, 0]);

function renderCourt() {
  return render(
    <svg>
      <CourtMarkings
        xScale={xScale}
        yScale={yScale}
        svgWidth={WIDTH}
        svgHeight={HEIGHT}
      />
    </svg>,
  ).container;
}

describe("CourtMarkings", () => {
  it("draws every marking of a FIBA half court", () => {
    const svg = renderCourt();

    // boundary (its top edge the half-court line, its bottom the baseline),
    // paint, two blocks
    expect(svg.querySelectorAll("rect")).toHaveLength(4);
    // rim
    expect(svg.querySelectorAll("circle")).toHaveLength(1);
    // free-throw and no-charge half circles, centre circle, three-point arc
    expect(svg.querySelectorAll("path")).toHaveLength(4);
    // backboard, stem, free-throw line, 2 no-charge sides, 6 lane ticks,
    // 2 three-point corner lines
    expect(svg.querySelectorAll("line")).toHaveLength(13);
  });

  it("draws the lines 5 cm wide at the chart's scale", () => {
    const svg = renderCourt();
    const widths = new Set(
      Array.from(svg.querySelectorAll("line, path, circle")).map((el) =>
        el.getAttribute("stroke-width"),
      ),
    );

    expect([...widths]).toEqual([String((0.05 * WIDTH) / COURT_WIDTH)]);
  });

  it("places the paint and the corner threes from court metres", () => {
    const svg = renderCourt();
    const paint = svg.querySelectorAll("rect")[1];

    expect(paint).toHaveAttribute("x", String(xScale(PAINT_X0)));
    expect(paint).toHaveAttribute("y", String(yScale(PAINT_HEIGHT)));
    const corners = Array.from(svg.querySelectorAll("line")).slice(-2);
    expect(corners.map((l) => l.getAttribute("x1"))).toEqual([
      String(xScale(THREE_PT_LINE_DIST)),
      String(xScale(COURT_WIDTH - THREE_PT_LINE_DIST)),
    ]);
  });
});
