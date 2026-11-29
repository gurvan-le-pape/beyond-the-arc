// src/frontend/features/shot-chart/components/variants/SeasonShotChart.spec.tsx
import { screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { SeasonShotChart } from "./SeasonShotChart";

/** The caption under the court, as the first case shows it renders. */
const CAPTION = ".mt-4.text-center";

describe("SeasonShotChart", () => {
  beforeAll(() => {
    // jsdom has no ResizeObserver; the court measures itself with one.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("titles the section and captions the chart", () => {
    const { container } = renderWithIntl(
      <SeasonShotChart shots={[]} title="Shot chart" description="2026-2027" />,
    );

    expect(
      screen.getByRole("heading", { name: "Shot chart" }),
    ).toBeInTheDocument();
    expect(container.querySelector(CAPTION)).toHaveTextContent("2026-2027");
  });

  it("leaves the caption out without a description", () => {
    const { container } = renderWithIntl(
      <SeasonShotChart shots={[]} title="Shot chart" />,
    );

    expect(container.querySelector(CAPTION)).toBeNull();
  });
});
