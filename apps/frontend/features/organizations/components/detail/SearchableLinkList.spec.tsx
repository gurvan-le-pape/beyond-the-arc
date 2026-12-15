// apps/frontend/features/organizations/components/detail/SearchableLinkList.spec.tsx
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { SearchableLinkList } from "./SearchableLinkList";

const CLUBS = [
  { id: 1, name: "Privas Ardèche Basket" },
  { id: 2, name: "AUBENAS BASKET" },
];

describe("SearchableLinkList", () => {
  it("matches names whatever their case and accents", async () => {
    renderWithIntl(
      <SearchableLinkList
        items={CLUBS}
        title="Clubs"
        basePath="/organizations/clubs"
      />,
    );

    await userEvent.type(screen.getByRole("searchbox"), "ardeche");

    expect(
      screen.getByRole("link", { name: "Privas Ardèche Basket" }),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: "AUBENAS BASKET" })).toBeNull();
  });
});
