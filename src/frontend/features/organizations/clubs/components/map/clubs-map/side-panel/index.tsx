// src/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/index.tsx
"use client";

import { memo, useCallback, useState } from "react";

import type { ClubBasic } from "../../../../types/ClubBasic";
import { Backdrop } from "./Backdrop";
import { ClubList } from "./ClubList";
import { OpenButton } from "./OpenButton";
import { PanelHeader } from "./PanelHeader";
import { SearchBar } from "./SearchBar";

/** Matches Tailwind's `lg`, the breakpoint where the backdrop stops. */
const PANEL_OPEN_BY_DEFAULT_QUERY = "(min-width: 1024px)";

interface SidePanelProps {
  clubs: ClubBasic[];
  onClubClick: (club: ClubBasic) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onClearSearch: () => void;
}

/**
 * Sliding side panel over the clubs map. Owns only its open/closed state; all
 * data arrives via props. Composes the open button, header, search bar, club
 * list, and the backdrop.
 *
 * Memoised because the map re-renders on every frame of a pan or zoom, while
 * the panel's props change only when the search does.
 */
export const SidePanel = memo(function SidePanel({
  clubs,
  onClubClick,
  query,
  onQueryChange,
  onClearSearch,
}: SidePanelProps) {
  // Open on wide screens only. Below `lg` the panel covers the map (full width
  // under `sm`, behind a backdrop up to `lg`), so a phone landed on a list with
  // no map in sight. The map is client-only (`ssr: false`), so `window` exists
  // on the first render and there is no server markup to disagree with.
  const [isOpen, setIsOpen] = useState(
    () => window.matchMedia(PANEL_OPEN_BY_DEFAULT_QUERY).matches,
  );

  const handleToggleOpen = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  // Below `lg` the panel hides the map, so a pick that opened the club's popup
  // behind it would show nothing. Close it to reveal the club on the map.
  const handleClubClick = useCallback(
    (club: ClubBasic) => {
      if (!window.matchMedia(PANEL_OPEN_BY_DEFAULT_QUERY).matches) {
        setIsOpen(false);
      }
      onClubClick(club);
    },
    [onClubClick],
  );

  return (
    <>
      {!isOpen && <OpenButton onOpen={handleToggleOpen} />}

      <div
        // Off-screen is not hidden: without inert the closed panel's search
        // field and every club row stay in the tab order.
        inert={!isOpen}
        className="fixed top-16 right-0 h-[calc(100vh-4rem)] surface-subtle shadow-2xl z-drawer w-full sm:w-96 transition-transform duration-300 ease-in-out"
        style={{
          transform: isOpen ? "translateX(0)" : "translateX(100%)",
        }}
      >
        <div className="flex flex-col h-full">
          <PanelHeader clubCount={clubs.length} onClose={handleToggleOpen} />

          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-divide flex-shrink-0">
              <SearchBar
                query={query}
                onQueryChange={onQueryChange}
                onClear={onClearSearch}
              />
            </div>

            <ClubList
              clubs={clubs}
              query={query}
              onClubClick={handleClubClick}
            />
          </div>
        </div>
      </div>

      {isOpen && <Backdrop onClose={handleToggleOpen} />}
    </>
  );
});
