// apps/frontend/shared/components/layout/header/HamburgerIcon.tsx
import { cn } from "@/shared/utils/cn";

const BAR =
  "absolute left-0 w-6 h-0.5 bg-text-emphasis rounded transition-all duration-300";

interface HamburgerIconProps {
  readonly open: boolean;
}

/**
 * The three-bar menu icon, animating into a cross when `open`. It draws the
 * icon only: the caller's `<button>` carries the click handler,
 * `aria-expanded`, `aria-controls` and accessible name.
 */
export function HamburgerIcon({ open }: HamburgerIconProps) {
  return (
    <span className="relative w-6 h-6 block">
      <span className={cn(BAR, "top-1", open && "rotate-45 top-3")} />
      <span className={cn(BAR, "top-3", open && "opacity-0")} />
      <span className={cn(BAR, "top-5", open && "-rotate-45 top-3")} />
    </span>
  );
}
