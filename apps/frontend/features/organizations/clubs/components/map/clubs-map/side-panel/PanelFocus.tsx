// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/PanelFocus.tsx
"use client";

import { type RefObject, useEffect, useRef } from "react";
import { useFocusManager } from "react-aria";

interface PanelFocusProps {
  readonly isOpen: boolean;
  /** Below `lg`, where the open panel covers the map. */
  readonly coversMap: boolean;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly openButtonRef: RefObject<HTMLButtonElement | null>;
}

/**
 * Moves focus with the panel where it covers the map: in when it opens, back
 * to the open button when it closes, unless the reader has already moved
 * focus elsewhere (the header beside the panel stays usable). Renders
 * nothing; it sits inside the panel's `FocusScope`.
 *
 * Not `FocusScope`'s own `autoFocus` and `restoreFocus`: those act on mount
 * and unmount, and remounting the panel's few thousand club rows on every open
 * took seconds on a slow phone.
 */
export function PanelFocus({
  isOpen,
  coversMap,
  panelRef,
  openButtonRef,
}: PanelFocusProps) {
  const focusManager = useFocusManager();
  const wasOpen = useRef(isOpen);

  useEffect(() => {
    if (isOpen === wasOpen.current) return;
    wasOpen.current = isOpen;
    if (!coversMap) return;

    if (isOpen) {
      focusManager?.focusFirst({ tabbable: true });
      return;
    }
    const active = document.activeElement;
    if (active === document.body || panelRef.current?.contains(active)) {
      openButtonRef.current?.focus();
    }
  }, [isOpen, coversMap, focusManager, panelRef, openButtonRef]);

  return null;
}
