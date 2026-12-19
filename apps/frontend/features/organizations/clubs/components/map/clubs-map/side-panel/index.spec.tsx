// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/index.spec.tsx
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { SidePanel } from "./index";

function renderPanel({ wide }: { wide: boolean }) {
  vi.stubGlobal("matchMedia", () => ({
    matches: wide,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  return renderWithIntl(
    <SidePanel
      liveFilter={{ isLiveOnly: false, onChange: vi.fn(), liveCount: 0 }}
      clubs={[]}
      onClubClick={vi.fn()}
      query=""
      onQueryChange={vi.fn()}
      onClearSearch={vi.fn()}
    />,
  );
}

const openButton = () => screen.getByRole("button", { name: "Club list" });

/** The drawer itself: the element that slides. */
function drawer() {
  return screen.getByRole("searchbox").closest("[class*='fixed']");
}

describe("SidePanel", () => {
  afterEach(() => vi.unstubAllGlobals());

  describe("below lg, where it covers the map", () => {
    it("starts closed, out of the tab order", () => {
      renderPanel({ wide: false });

      expect(drawer()).toHaveAttribute("inert");
    });

    it("moves focus into the panel when it opens", async () => {
      renderPanel({ wide: false });

      await userEvent.click(openButton());

      await waitFor(() =>
        expect(drawer()).toContainElement(
          document.activeElement as HTMLElement,
        ),
      );
    });

    it("stays non-modal, so the page around it keeps working", async () => {
      renderPanel({ wide: false });

      await userEvent.click(openButton());

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it.each([
      ["Escape", () => userEvent.keyboard("{Escape}")],
      [
        "its close button",
        () =>
          userEvent.click(screen.getByRole("button", { name: "Close panel" })),
      ],
    ])(
      "closes on %s and gives focus back to the open button",
      async (_, close) => {
        renderPanel({ wide: false });
        await userEvent.click(openButton());

        await close();

        expect(drawer()).toHaveAttribute("inert");
        await waitFor(() => expect(openButton()).toHaveFocus());
      },
    );
  });

  describe("from lg, beside the map", () => {
    it("starts open and focusable, without taking focus", () => {
      renderPanel({ wide: true });

      expect(drawer()).not.toHaveAttribute("inert");
      expect(screen.getByRole("searchbox")).not.toHaveFocus();
    });

    it("takes the closed drawer out of the tab order", async () => {
      renderPanel({ wide: true });

      await userEvent.click(
        screen.getByRole("button", { name: "Close panel" }),
      );

      expect(drawer()).toHaveAttribute("inert");
    });
  });
});
