// src/frontend/features/shot-chart/components/overlays/HotspotsOverlay.spec.tsx
import { fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { binHotspots, HOTSPOT_ZONES } from "@/features/shot-chart/utils";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { HotspotsOverlay } from "./HotspotsOverlay";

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

/** The shaded shape of every zone, rectangles and polygons, in DOM order. */
const shapes = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("rect, polygon"));

describe("HotspotsOverlay", () => {
  it("draws every zone once, in draw order", () => {
    const { container } = renderOverlay([]);

    expect(shapes(container)).toHaveLength(HOTSPOT_ZONES.length);
    const rects = container.querySelectorAll("rect").length;
    expect(rects).toBe(HOTSPOT_ZONES.filter((z) => z.shape === "rect").length);
  });

  it("shades a zone with shots and leaves an empty one faint", () => {
    const { container } = renderOverlay([{ x: 3.5, y: 7.0, made: true }]);
    const byKey = new Map(
      HOTSPOT_ZONES.map((zone, i) => [zone.key, shapes(container)[i]]),
    );

    expect(byKey.get("arc_left")).toHaveAttribute("fill-opacity", "0.7");
    expect(byKey.get("arc_right")).toHaveAttribute("fill-opacity", "0.18");
  });

  it("shows a zone's counts while hovered and hides them on leave", () => {
    const { container } = renderOverlay([
      { x: 3.5, y: 7.0, made: true },
      { x: 3.5, y: 7.0, made: false },
    ]);
    const arcLeft =
      shapes(container)[HOTSPOT_ZONES.findIndex((z) => z.key === "arc_left")];

    fireEvent.mouseMove(arcLeft, { clientX: 40, clientY: 40 });
    const tooltip = document.body.querySelector(".shotchart-tooltip");
    expect(tooltip).toHaveTextContent("Total: 2");
    expect(tooltip).toHaveTextContent("Made: 1");
    expect(tooltip).toHaveTextContent("50%");

    fireEvent.mouseLeave(arcLeft);
    expect(document.body.querySelector(".shotchart-tooltip")).toBeNull();
  });
});
