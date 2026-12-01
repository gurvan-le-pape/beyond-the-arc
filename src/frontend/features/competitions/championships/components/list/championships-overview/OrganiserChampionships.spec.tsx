// src/frontend/features/competitions/championships/components/list/championships-overview/OrganiserChampionships.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { OrganiserChampionships } from "./OrganiserChampionships";

vi.mock("@/features/competitions/championships/api/useChampionships", () => ({
  useChampionships: () => ({
    data: undefined,
    error: null,
    isLoading: true,
    refetch: vi.fn(),
  }),
}));

describe("OrganiserChampionships", () => {
  it("shows the loading block under the organiser's heading", () => {
    renderWithIntl(
      <OrganiserChampionships
        level="departmental"
        id={1}
        organiser={{ id: 1, name: "Ain", code: "1" }}
        onBack={vi.fn()}
      />,
    );
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Ain/ })).toBeInTheDocument();
  });
});
