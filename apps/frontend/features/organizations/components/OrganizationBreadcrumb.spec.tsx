// apps/frontend/features/organizations/components/OrganizationBreadcrumb.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { OrganizationBreadcrumb } from "./OrganizationBreadcrumb";

describe("OrganizationBreadcrumb", () => {
  it("ends a directory page on the directory", () => {
    renderWithIntl(<OrganizationBreadcrumb kind="committees" />);

    expect(screen.getByRole("link", { name: "Organizations" })).toHaveAttribute(
      "href",
      "/en/organizations",
    );
    expect(screen.queryByRole("link", { name: "Committees" })).toBeNull();
    expect(screen.getByText("Committees")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("links the directory from a detail page and ends on the organisation", () => {
    renderWithIntl(
      <OrganizationBreadcrumb kind="clubs" current="Garonne BC" />,
    );

    expect(screen.getByRole("link", { name: "Clubs" })).toHaveAttribute(
      "href",
      "/en/organizations/clubs",
    );
    expect(screen.getByText("Garonne BC")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
