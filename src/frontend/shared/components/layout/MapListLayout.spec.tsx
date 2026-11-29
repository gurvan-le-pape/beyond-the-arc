// src/frontend/shared/components/layout/MapListLayout.spec.tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MapListLayout } from "./MapListLayout";

describe("MapListLayout", () => {
  it("keeps the controls at every width and hides only the map below lg", () => {
    render(
      <MapListLayout
        hideMapBelowLg
        controls={<input aria-label="search" />}
        map={<p>map</p>}
      >
        <p>list</p>
      </MapListLayout>,
    );
    expect(screen.getByLabelText("search").parentElement).not.toHaveClass(
      "hidden",
    );
    expect(screen.getByText("map").parentElement).toHaveClass("hidden");
    expect(screen.getByText("list")).toBeInTheDocument();
  });

  it("drops the whole column below lg when it holds only the map", () => {
    render(
      <MapListLayout hideMapBelowLg map={<p>map</p>}>
        <p>list</p>
      </MapListLayout>,
    );
    expect(screen.getByText("map").parentElement?.parentElement).toHaveClass(
      "hidden",
    );
  });

  it("gives a wide table two thirds of the width", () => {
    const { container } = render(
      <MapListLayout split="wide-list" map={<p>map</p>}>
        <p>list</p>
      </MapListLayout>,
    );
    expect(container.firstChild).toHaveClass(
      "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
    );
  });
});
