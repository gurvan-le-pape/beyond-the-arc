// src/frontend/features/shot-chart/components/overlays/HotspotsOverlay.spec.tsx
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  binHotspots,
  HOTSPOT_ZONES,
} from "@/features/shot-chart/utils/overlays/hotspots/hotspotZones";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { HotspotsOverlay } from "./HotspotsOverlay";

const WING_TWO = { x: 3, y: 5 };

const scale = (v: number) => v * 20;

function renderOverlay(shots: { x: number; y: number; made: boolean }[]) {
  const { stats, maxTotal } = binHotspots(shots);
  return renderWithIntl(
    <svg>
      <HotspotsOverlay
        stats={stats}
        xScale={scale}
        yScale={scale}
        svgWidth={300}
        maxTotal={maxTotal}
      />
    </svg>,
  );
}

/** Each zone's shaded path, keyed by zone, in `HOTSPOT_ZONES` order. */
const pathsByKey = (container: HTMLElement) => {
  const paths = Array.from(container.querySelectorAll("path"));
  return new Map(HOTSPOT_ZONES.map((zone, i) => [zone.key, paths[i]]));
};

describe("HotspotsOverlay", () => {
  it("draws one path per zone, cutting the restricted area out of the short paint", () => {
    const { container } = renderOverlay([]);
    const paths = container.querySelectorAll("path");

    expect(paths).toHaveLength(HOTSPOT_ZONES.length);
    const shortPaint = pathsByKey(container).get("paint_short");
    expect(shortPaint?.getAttribute("d")?.match(/M/g)).toHaveLength(2);
    expect(shortPaint).toHaveAttribute("fill-rule", "evenodd");
  });

  it("shades a zone with shots and leaves an empty one faint", () => {
    const { container } = renderOverlay([{ ...WING_TWO, made: true }]);
    const byKey = pathsByKey(container);

    expect(byKey.get("mid_wing_left")).toHaveAttribute("fill-opacity", "0.7");
    expect(byKey.get("mid_wing_right")).toHaveAttribute("fill-opacity", "0.18");
  });

  it("pins a corner label inside its sideline", () => {
    const { container } = renderOverlay([{ x: 0.4, y: 1.5, made: true }]);
    const label = Array.from(container.querySelectorAll("text")).find(
      (t) => t.getAttribute("text-anchor") === "start" && t.textContent,
    );

    expect(label).toHaveAttribute("x", "4");
    expect(label).toHaveTextContent("100%");
  });

  it("shows a zone's counts while hovered and hides them on leave", () => {
    const { container } = renderOverlay([
      { ...WING_TWO, made: true },
      { ...WING_TWO, made: false },
    ]);
    const wing = pathsByKey(container).get("mid_wing_left") as SVGPathElement;

    fireEvent.mouseMove(wing, { clientX: 40, clientY: 40 });
    const tooltip = document.body.querySelector(".shotchart-tooltip");
    expect(tooltip).toHaveTextContent("Total: 2");
    expect(tooltip).toHaveTextContent("Made: 1");
    expect(tooltip).toHaveTextContent("Missed: 1");
    expect(tooltip).toHaveTextContent("FG%: 50%");

    fireEvent.mouseLeave(wing);
    expect(document.body.querySelector(".shotchart-tooltip")).toBeNull();
  });

  it("labels only the zones with shots, with their FG% alone", () => {
    const { container } = renderOverlay([
      { ...WING_TWO, made: true },
      { ...WING_TWO, made: false },
    ]);
    const labels = Array.from(container.querySelectorAll("text"));

    expect(labels).toHaveLength(1);
    expect(labels[0]).toHaveTextContent(/^50%$/);
    expect(labels[0]).toHaveAttribute("dominant-baseline", "middle");
  });

  it("shows a dash for the FG% of a hovered zone with no shots", () => {
    const { container } = renderOverlay([]);
    const empty = pathsByKey(container).get("three_top") as SVGPathElement;

    fireEvent.mouseMove(empty, { clientX: 10, clientY: 10 });
    const tooltip = document.body.querySelector(".shotchart-tooltip");
    expect(tooltip).toHaveTextContent("Total: 0");
    expect(tooltip).toHaveTextContent("FG%: -");
  });
});
