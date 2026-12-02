// src/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/index.spec.tsx
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { SidePanel } from "./index";

function renderPanel({ wide }: { wide: boolean }) {
  vi.stubGlobal("matchMedia", () => ({ matches: wide }));
  return renderWithIntl(
    <SidePanel
      clubs={[]}
      onClubClick={vi.fn()}
      query=""
      onQueryChange={vi.fn()}
      onClearSearch={vi.fn()}
    />,
  );
}

/** The panel itself: the element that slides, around the search field. */
function panel() {
  return screen.getByRole("searchbox").closest("[class*='fixed']");
}

describe("SidePanel", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("takes the closed panel out of the tab order", () => {
    renderPanel({ wide: false });

    expect(panel()).toHaveAttribute("inert");
  });

  it("puts the panel back in the tab order once opened", async () => {
    renderPanel({ wide: false });

    await userEvent.click(screen.getByRole("button", { name: /list/i }));

    expect(panel()).not.toHaveAttribute("inert");
  });

  it("starts open, and focusable, on a wide screen", () => {
    renderPanel({ wide: true });

    expect(panel()).not.toHaveAttribute("inert");
  });
});
