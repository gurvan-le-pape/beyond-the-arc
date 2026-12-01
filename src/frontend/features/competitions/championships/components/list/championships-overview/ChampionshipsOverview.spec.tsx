// src/frontend/features/competitions/championships/components/list/championships-overview/ChampionshipsOverview.spec.tsx
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { ChampionshipsOverview } from "./index";
import { useOrganisers } from "./useOrganisers";

vi.mock("./useOrganisers", () => ({ useOrganisers: vi.fn() }));
vi.mock("./OrganiserMap", () => ({ OrganiserMap: () => null }));
vi.mock(
  "@/features/competitions/championships/hooks/useChampionshipsFilterState",
  () => ({
    useChampionshipsFilterState: () => ({ filters: {}, set: vi.fn() }),
  }),
);

describe("ChampionshipsOverview", () => {
  beforeEach(() => {
    vi.mocked(useOrganisers).mockReset();
  });

  it("shows a spinner, not an empty list, while the organisers load", () => {
    vi.mocked(useOrganisers).mockReturnValue({
      organisers: [],
      isLoading: true,
      error: null,
      retry: vi.fn(),
    } as never);
    renderWithIntl(<ChampionshipsOverview level="departmental" />);
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("lists the organisers once they arrive", () => {
    vi.mocked(useOrganisers).mockReturnValue({
      organisers: [{ id: 1, name: "Ain", code: "1", group: "Auvergne" }],
      isLoading: false,
      error: null,
      retry: vi.fn(),
    } as never);
    renderWithIntl(<ChampionshipsOverview level="departmental" />);
    expect(screen.getByRole("link", { name: /Ain/ })).toBeInTheDocument();
  });
});
