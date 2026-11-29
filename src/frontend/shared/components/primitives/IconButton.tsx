// src/frontend/shared/components/primitives/IconButton.tsx
"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode, Ref } from "react";
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from "react-aria-components";

const iconButtonVariants = cva(
  "inline-flex shrink-0 items-center justify-center transition-colors duration-200 focus-ring " +
    "disabled:pointer-events-none disabled:opacity-30",
  {
    variants: {
      variant: {
        ghost:
          "text-text-body hover:bg-surface-inset hover:text-text-heading aria-expanded:bg-surface-inset",
        outline:
          "border border-divide surface-raised text-text-muted hover:bg-tint-primary hover:text-ink-primary",
        // Beside `Button variant="control"`, as pagination's arrows sit beside its pages.
        control:
          "border border-divide surface-subtle text-text-emphasis hover:bg-surface-inset",
        // On a `bg-solid-*` fill, such as a modal's coloured header.
        onSolid:
          "bg-on-solid-primary/10 text-on-solid-primary hover:bg-on-solid-primary/20",
      },
      size: {
        // Inside a control or a chip: a field's clear, a popover's close.
        xs: "h-6 w-6 [&_svg]:h-3.5 [&_svg]:w-3.5",
        sm: "h-8 w-8 [&_svg]:h-4 [&_svg]:w-4",
        md: "h-9 w-9 [&_svg]:h-5 [&_svg]:w-5",
        lg: "h-10 w-10 [&_svg]:h-5 [&_svg]:w-5",
      },
      shape: {
        square: "rounded-button",
        circle: "rounded-full",
      },
    },
    defaultVariants: { variant: "ghost", size: "md", shape: "square" },
  },
);

interface IconButtonProps
  extends
    Omit<AriaButtonProps, "className" | "style" | "children" | "aria-label">,
    VariantProps<typeof iconButtonVariants> {
  /** The accessible name — the icon says nothing to a screen reader. */
  readonly label: string;
  /** The icon, sized by `size`. */
  readonly children: ReactNode;
  readonly ref?: Ref<HTMLButtonElement>;
}

/**
 * A button whose only content is an icon: close, clear, expand, scroll. On
 * React Aria's Button, so it takes `onPress` and `isDisabled`.
 *
 * `label` is required and becomes the accessible name, since the icon carries
 * none. An `aria-expanded` button shows its open state with the hover fill.
 *
 * Takes no `className`: the variants are the whole of its look. Position it by
 * wrapping it.
 */
export function IconButton({
  label,
  variant,
  size,
  shape,
  ...props
}: Readonly<IconButtonProps>) {
  return (
    <AriaButton
      {...props}
      aria-label={label}
      className={iconButtonVariants({ variant, size, shape })}
    />
  );
}
