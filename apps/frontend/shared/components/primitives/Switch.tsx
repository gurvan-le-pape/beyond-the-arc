// apps/frontend/shared/components/primitives/Switch.tsx
"use client";

import { Switch as AriaSwitch } from "react-aria-components";

import { cn } from "@/shared/utils/cn";

const SIZES = {
  sm: {
    track: "h-5 w-9",
    thumb: "h-3.5 w-3.5 group-data-[selected]:translate-x-4",
  },
  md: {
    track: "h-6 w-11",
    thumb: "h-4 w-4 group-data-[selected]:translate-x-6",
  },
} as const;

export interface SwitchProps {
  readonly isSelected: boolean;
  readonly onChange: (isSelected: boolean) => void;
  /** Shown before the track, and the switch's accessible name. */
  readonly label: string;
  readonly size?: keyof typeof SIZES;
}

/**
 * Switch — an on/off setting, on React Aria's Switch over a native checkbox
 * with the switch role.
 *
 * The label and the track share one `<label>`, so clicking either toggles it
 * and the label names it. Track and thumb both follow React Aria's
 * `data-selected`, so they cannot disagree. Use for on/off settings and preferences; for
 * switching between views, a `SegmentedControl`.
 *
 * @example
 * <Switch isSelected={latestFirst} onChange={setLatestFirst} label="Latest first" size="sm" />
 */
export function Switch({
  isSelected,
  onChange,
  label,
  size = "md",
}: SwitchProps) {
  const s = SIZES[size];

  return (
    <AriaSwitch
      isSelected={isSelected}
      onChange={onChange}
      className="group focus-ring inline-flex cursor-pointer items-center gap-2 rounded-sm text-sm text-text-secondary"
    >
      {label}
      <span
        className={cn(
          "relative inline-flex shrink-0 items-center rounded-full bg-divide transition-colors",
          "group-data-[selected]:bg-solid-primary",
          s.track,
        )}
      >
        <span
          className={cn(
            "inline-block translate-x-1 rounded-full bg-surface-raised shadow-sm transition-transform",
            s.thumb,
          )}
        />
      </span>
    </AriaSwitch>
  );
}
