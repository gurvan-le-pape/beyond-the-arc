// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/index.tsx
"use client";

import { memo, useCallback, useRef, useState } from "react";
import { FocusScope, useKeyboard } from "react-aria";

import { LG_UP, useMediaQuery } from "@/shared/hooks/useMediaQuery";

import type { ClubBasic } from "../../../../types/ClubBasic";
import { Backdrop } from "./Backdrop";
import { ClubList } from "./ClubList";
import { type LiveFilter, LiveSwitch } from "./LiveSwitch";
import { OpenButton } from "./OpenButton";
import { PanelFocus } from "./PanelFocus";
import { PanelHeader } from "./PanelHeader";
import { SearchBar } from "./SearchBar";

interface SidePanelProps {
  clubs: ClubBasic[];
  onClubClick: (club: ClubBasic) => void;
  query: string;
  onQueryChange: (query: string) => void;
  onClearSearch: () => void;
  /** The "Live now" switch: only the clubs playing now on the map and in the list. */
  liveFilter: LiveFilter;
}

/**
 * Sliding side panel over the clubs map. Owns only its open/closed state; all
 * data arrives via props. Composes the open button, header, search bar, club
 * list, and the backdrop.
 *
 * **Below `lg` it covers the map** (all of it under `sm`), so opening it moves
 * focus in, Escape closes it, and closing it gives focus back to the open
 * button. It stays non-modal: the site header beside it keeps working.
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
  liveFilter,
}: SidePanelProps) {
  // Open on wide screens only. Below `lg` the panel covers the map (full width
  // under `sm`, behind a backdrop up to `lg`), so a phone landed on a list with
  // no map in sight. The map is client-only (`ssr: false`), so `window` exists
  // on the first render and there is no server markup to disagree with.
  const [isOpen, setIsOpen] = useState(() => window.matchMedia(LG_UP).matches);
  // Client-only, like the whole map, so the server value is never used.
  const coversMap = !useMediaQuery(LG_UP, true);
  const panelRef = useRef<HTMLDivElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);

  const handleToggleOpen = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  // Below `lg` the panel hides the map, so a pick that opened the club's popup
  // behind it would show nothing. Close it to reveal the club on the map.
  const handleClubClick = useCallback(
    (club: ClubBasic) => {
      if (!window.matchMedia(LG_UP).matches) {
        setIsOpen(false);
      }
      onClubClick(club);
    },
    [onClubClick],
  );

  const contents = (
    <div className="flex flex-col h-full">
      <PanelHeader clubCount={clubs.length} onClose={handleToggleOpen} />

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-divide flex-shrink-0 space-y-3">
          <SearchBar
            query={query}
            onQueryChange={onQueryChange}
            onClear={onClearSearch}
          />
          <LiveSwitch {...liveFilter} />
        </div>

        <ClubList clubs={clubs} query={query} onClubClick={handleClubClick} />
      </div>
    </div>
  );

  // The search field keeps an Escape that clears its text, so a second Escape
  // closes the panel.
  const { keyboardProps } = useKeyboard({
    isDisabled: !(coversMap && isOpen),
    onKeyDown: (event) => {
      if (event.key === "Escape") setIsOpen(false);
      else event.continuePropagation();
    },
  });

  return (
    <>
      {/* Below `lg` the open panel covers the button, which stays mounted so
          focus has somewhere to return when the panel closes. */}
      {(coversMap || !isOpen) && (
        <OpenButton ref={openButtonRef} onOpen={handleToggleOpen} />
      )}

      <div
        ref={panelRef}
        // Off-screen is not hidden: without inert the closed panel's search
        // field and every club row stay in the tab order.
        inert={!isOpen}
        className="fixed top-16 right-0 h-[calc(100vh-4rem)] surface-subtle shadow-2xl z-drawer w-full sm:w-96 transition-transform duration-300 ease-in-out"
        style={{
          transform: isOpen ? "translateX(0)" : "translateX(100%)",
        }}
        {...keyboardProps}
      >
        <FocusScope>
          <PanelFocus
            isOpen={isOpen}
            coversMap={coversMap}
            panelRef={panelRef}
            openButtonRef={openButtonRef}
          />
          {contents}
        </FocusScope>
      </div>

      {isOpen && <Backdrop onClose={handleToggleOpen} />}
    </>
  );
});
