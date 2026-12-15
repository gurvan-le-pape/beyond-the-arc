// apps/frontend/shared/components/navigation/QueryTabs.spec.tsx
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TabPanel } from "@/shared/components/primitives/Tabs";

import { QueryTabs } from "./QueryTabs";

// Next keeps `useSearchParams` in step with `history.replaceState` by patching
// it. The same arrangement here: replaceState announces the change, and the
// hook re-reads `location.search`, so a tab switch round-trips through the URL.
const URL_CHANGE = "test:urlchange";

vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (notify) => {
          globalThis.addEventListener(URL_CHANGE, notify);
          return () => globalThis.removeEventListener(URL_CHANGE, notify);
        },
        () => globalThis.location.search,
      ),
    ),
}));

const replaceState = globalThis.history.replaceState.bind(globalThis.history);

/** The Explore page's tabs. */
const TABS = [
  { value: "players", label: "Players" },
  { value: "teams", label: "Teams" },
  { value: "matches", label: "Matches" },
];

beforeEach(() => {
  vi.spyOn(globalThis.history, "replaceState").mockImplementation((...args) => {
    replaceState(...args);
    globalThis.dispatchEvent(new Event(URL_CHANGE));
  });
});

function renderTabs(query: string, defaultTab?: string) {
  act(() => globalThis.history.replaceState(null, "", `/search${query}`));
  render(
    <QueryTabs tabs={TABS} defaultTab={defaultTab}>
      {TABS.map((tab) => (
        <TabPanel key={tab.value} id={tab.value}>
          {`${tab.label} panel`}
        </TabPanel>
      ))}
    </QueryTabs>,
  );
}

const selectedTab = () => screen.getByRole("tab", { selected: true });

describe("QueryTabs", () => {
  it("opens on the tab the URL names", () => {
    renderTabs("?tab=teams");

    expect(selectedTab()).toHaveTextContent("Teams");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Teams panel");
  });

  it("falls back to the default tab for a ?tab= it does not know", () => {
    renderTabs("?tab=clubs", "matches");

    expect(selectedTab()).toHaveTextContent("Matches");
  });

  it("falls back to the first tab when there is no default", () => {
    renderTabs("?tab=clubs");

    expect(selectedTab()).toHaveTextContent("Players");
  });

  it("drops the previous tab's filters when switching", async () => {
    renderTabs("?tab=players&number=23&q=dupont");

    await userEvent.setup().click(screen.getByRole("tab", { name: "Teams" }));

    expect(globalThis.location.search).toBe("?tab=teams");
    expect(selectedTab()).toHaveTextContent("Teams");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Teams panel");
  });
});
