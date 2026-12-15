// apps/frontend/features/shot-chart/components/headers/ScatterHeader.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { ScatterOverlay } from "../overlays/ScatterOverlay";
import { ScatterHeader } from "./ScatterHeader";

const identity = (value: number) => value;

/** A glyph's markup with its position stripped, so a legend mark and a court mark compare. */
function shape(element: Element): string {
  const clone = element.cloneNode() as Element;
  for (const attribute of ["cx", "cy", "d"]) clone.removeAttribute(attribute);
  return clone.outerHTML;
}

describe("ScatterHeader", () => {
  it("draws each legend mark as the court draws that kind of shot", () => {
    const { container } = renderWithIntl(
      <>
        <ScatterHeader />
        <svg data-testid="court">
          <ScatterOverlay
            shots={[
              { x: 3, y: 4, made: true },
              { x: 5, y: 6, made: false },
            ]}
            xScale={identity}
            yScale={identity}
          />
        </svg>
      </>,
    );

    expect(screen.getByText("Made")).toBeInTheDocument();
    expect(screen.getByText("Missed")).toBeInTheDocument();
    const legend = [...container.querySelectorAll("span > svg > *")];
    const court = [...screen.getByTestId("court").querySelectorAll("g > *")];
    expect(legend.map(shape)).toEqual(court.map(shape));
    expect(legend.map((glyph) => glyph.tagName)).toEqual(["circle", "path"]);
  });

  it("puts a miss's cross on its centre", () => {
    const { container } = renderWithIntl(
      <svg>
        <ScatterOverlay
          shots={[{ x: 10, y: 20, made: false }]}
          xScale={identity}
          yScale={identity}
        />
      </svg>,
    );

    expect(container.querySelector("path")).toHaveAttribute(
      "d",
      "M 4,14 L 16,26 M 4,26 L 16,14",
    );
  });
});
