// apps/frontend/shared/components/primitives/BottomSheet.tsx
"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dialog as AriaDialog,
  Heading as AriaHeading,
  Modal as AriaModal,
  ModalOverlay as AriaModalOverlay,
} from "react-aria-components";

import { cn } from "@/shared/utils/cn";

import { IconButton } from "./IconButton";

interface BottomSheetProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly children: React.ReactNode;
  readonly footer?: React.ReactNode;
  /** Copy the sheet cannot know: the names of its drag handle and close button. */
  readonly labels: { readonly close: string; readonly dragToClose: string };
}

/**
 * A drag-to-dismiss sheet anchored to the bottom of the viewport, on React
 * Aria's modal: focus moves into the sheet and stays there, the page behind
 * is hidden from assistive technology and stops scrolling, and on close focus
 * returns to whatever opened it.
 *
 * `onClose` fires on the close button, Escape, a tap on the scrim, and once a
 * drag passes roughly a third of the sheet's height. A popup opened inside
 * (a `Select`'s list) portals to `<body>` like any other and React Aria
 * stacks it above the sheet; a tap in that popup does not close the sheet.
 *
 * **`isOpen` drives the modal**, so the caller can keep the sheet mounted and
 * toggle the prop (as `FiltersShell` does), or mount it only while open.
 *
 * **Mobile only, and the caller must enforce that.** The sheet carries
 * `md:hidden`, which hides it without closing it: rendered open on a wide
 * viewport it would still hide the page from assistive technology and lock
 * its scroll behind a `display: none` element. Gate it at the call site, as
 * `FiltersShell` and `MobileMenu` do.
 */
export function BottomSheet({
  isOpen,
  onClose,
  title,
  children,
  footer,
  labels,
}: BottomSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const dragStartY = useRef<number | null>(null);
  // The offset is read from a ref in `handleDragEnd` so that callback can be
  // stable — otherwise it is recreated on every drag frame and the
  // mousemove/mouseup listeners below rebind on every move.
  const dragOffsetRef = useRef(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragStart = (clientY: number) => {
    dragStartY.current = clientY;
    setIsDragging(true);
  };

  const handleDragMove = useCallback((clientY: number) => {
    if (dragStartY.current === null) return;
    const offset = Math.max(0, clientY - dragStartY.current);
    dragOffsetRef.current = offset;
    setDragOffset(offset);
  }, []);

  const resetDrag = useCallback(() => {
    dragStartY.current = null;
    dragOffsetRef.current = 0;
    setDragOffset(0);
    setIsDragging(false);
  }, []);

  const handleDragEnd = useCallback(() => {
    const sheetHeight = sheetRef.current?.offsetHeight ?? 300;
    if (dragOffsetRef.current > sheetHeight * 0.35) onClose();
    resetDrag();
  }, [onClose, resetDrag]);

  useEffect(() => {
    if (!isDragging) return;
    const onMouseMove = (e: MouseEvent) => handleDragMove(e.clientY);
    const onMouseUp = () => handleDragEnd();
    globalThis.addEventListener("mousemove", onMouseMove);
    globalThis.addEventListener("mouseup", onMouseUp);
    return () => {
      globalThis.removeEventListener("mousemove", onMouseMove);
      globalThis.removeEventListener("mouseup", onMouseUp);
    };
  }, [isDragging, handleDragMove, handleDragEnd]);

  return (
    <AriaModalOverlay
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable
      className="fixed inset-0 z-modal bg-backdrop backdrop-blur-sm md:hidden data-[entering]:animate-fade-in data-[exiting]:animate-fade-out"
    >
      <AriaModal
        className={cn(
          "fixed bottom-0 inset-x-0",
          "data-[entering]:animate-sheet-in data-[exiting]:animate-sheet-out",
          !isDragging && "transition-transform duration-300",
        )}
        style={{ transform: `translateY(${dragOffset}px)` }}
      >
        <AriaDialog
          ref={sheetRef}
          className={cn(
            "surface-raised rounded-t-2xl shadow-2xl",
            "max-h-[90vh] flex flex-col outline-none",
          )}
        >
          <button
            type="button"
            aria-label={labels.dragToClose}
            className="flex justify-center pt-3 pb-1 cursor-grab active:cursor-grabbing touch-none w-full"
            onTouchStart={(e) => {
              const touch = e.touches[0];
              if (touch) handleDragStart(touch.clientY);
            }}
            onTouchMove={(e) => {
              const touch = e.touches[0];
              if (touch) handleDragMove(touch.clientY);
            }}
            onTouchEnd={handleDragEnd}
            // The system took the touch: the reader never let go, so nothing closes.
            onTouchCancel={resetDrag}
            onMouseDown={(e) => handleDragStart(e.clientY)}
            onKeyDown={(e) => {
              // Enter and Space both close, matching native button activation;
              // Space's default (page scroll) must be suppressed.
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClose();
              }
            }}
          >
            <div className="w-10 h-1 rounded-full bg-divide" />
          </button>

          <div className="flex items-center justify-between px-5 py-3 border-b border-divide">
            <AriaHeading
              slot="title"
              className="text-base font-semibold text-text-heading"
            >
              {title}
            </AriaHeading>
            <IconButton label={labels.close} onPress={onClose}>
              <X aria-hidden="true" />
            </IconButton>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
            {children}
          </div>

          {footer && (
            <div className="px-5 py-4 border-t border-divide">{footer}</div>
          )}
        </AriaDialog>
      </AriaModal>
    </AriaModalOverlay>
  );
}
