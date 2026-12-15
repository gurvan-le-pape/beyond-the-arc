// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/ClubListEmptyState.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { ClubListEmptyState } from "./ClubListEmptyState";

describe("ClubListEmptyState", () => {
  it("says the search found nothing when there is a query", () => {
    renderWithIntl(<ClubListEmptyState query="xyz" />);

    expect(screen.getByText("No results")).toBeInTheDocument();
    expect(screen.getByText("Try another search")).toBeInTheDocument();
  });

  it("says there are no clubs, and nothing about zooming, without one", () => {
    renderWithIntl(<ClubListEmptyState query="" />);

    expect(screen.getByText("No clubs found")).toBeInTheDocument();
    expect(screen.queryByText(/zoom/i)).not.toBeInTheDocument();
  });
});
