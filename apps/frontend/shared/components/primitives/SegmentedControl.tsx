// apps/frontend/shared/components/primitives/SegmentedControl.tsx
"use client";

import { cva } from "class-variance-authority";
import type { ReactNode } from "react";
import { Radio, RadioGroup } from "react-aria-components";

import { cn } from "@/shared/utils/cn";

export interface SegmentedControlOption<TValue extends string> {
  readonly value: TValue;
  readonly label: ReactNode;
}

/**
 * The look of a segmented choice: options side by side in one thin frame, the
 * selected one tinted.
 *
 * Shared by `SegmentedControl`, which picks a value on the page, and by the
 * header's `LocaleSwitcher`, whose options are links, so the two read as one
 * control. Both are client modules, so the styles can live here.
 */
export const segmentGroupClass =
  "inline-flex flex-wrap gap-1 rounded-lg border border-divide p-1";

export const segmentOptionVariants = cva(
  "rounded-lg transition-colors duration-150 focus-ring",
  {
    variants: {
      size: {
        sm: "px-2.5 py-1 text-xs",
        md: "px-3 py-1.5 text-sm",
      },
      selected: {
        true: "bg-tint-primary text-ink-primary font-semibold",
        false: "text-text-body font-medium hover:text-text-heading",
      },
    },
    defaultVariants: { size: "md", selected: false },
  },
);

interface SegmentedControlProps<TValue extends string> {
  /** What is being chosen — the group's accessible name ("Quarter", "Shots"). */
  readonly label: string;
  readonly options: readonly SegmentedControlOption<TValue>[];
  readonly value: TValue;
  readonly onChange: (value: TValue) => void;
  readonly size?: "sm" | "md";
}

/**
 * One choice among a few, all visible at once — a quarter, a shot filter, a
 * colour scale.
 *
 * React Aria's radio group, over native radio inputs: one tab stop (the
 * selected option), the arrow keys move the selection, and a screen reader
 * announces the group and which option is checked. For an on/off setting use
 * `Switch`; for a choice among many, a select.
 */
export function SegmentedControl<TValue extends string>({
  label,
  options,
  value,
  onChange,
  size = "md",
}: SegmentedControlProps<TValue>) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onChange={(next) => onChange(next as TValue)}
      orientation="horizontal"
      className={segmentGroupClass}
    >
      {options.map((option) => (
        <Radio
          key={option.value}
          value={option.value}
          className={({ isSelected }) =>
            cn(
              segmentOptionVariants({ size, selected: isSelected }),
              "cursor-pointer",
            )
          }
        >
          {option.label}
        </Radio>
      ))}
    </RadioGroup>
  );
}
