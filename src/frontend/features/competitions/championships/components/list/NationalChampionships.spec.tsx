// src/frontend/features/competitions/championships/components/list/NationalChampionships.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { NationalChampionships } from "./NationalChampionships";

vi.mock("@/features/competitions/championships/api/useChampionships", () => ({
  useChampionships: () => ({
    data: undefined,
    error: null,
    isLoading: true,
    refetch: vi.fn(),
  }),
}));

describe("NationalChampionships", () => {
  it("shows the loading block while the championships load", () => {
    renderWithIntl(<NationalChampionships />);
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });
});
