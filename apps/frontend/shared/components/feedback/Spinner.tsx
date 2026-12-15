// apps/frontend/shared/components/feedback/Spinner.tsx
import { useTranslations } from "next-intl";

import { cn } from "@/shared/utils/cn";

interface SpinnerProps {
  readonly size?: "sm" | "md" | "lg";
  readonly className?: string;
}

/**
 * A spinner for a region that is still loading.
 *
 * Announces itself: the region is `aria-live="polite"` and carries visually
 * hidden text, so a screen reader hears that loading is under way rather than
 * silence. Callers do not need to add their own live region around it.
 *
 * Colour comes from `text-ink-primary`; `size` picks one of three fixed dimensions
 * and `className` positions the wrapper.
 */
export function Spinner({ size = "md", className }: SpinnerProps) {
  const tCommon = useTranslations("common");

  const sizeClasses = {
    sm: "h-4 w-4",
    md: "h-8 w-8",
    lg: "h-12 w-12",
  };

  return (
    <div
      className={cn("flex items-center justify-center", className)}
      aria-live="polite"
    >
      {/* Its own SVG, not lucide's: lucide's loaders are spoked or a bare arc,
          not this faint track with a bright quarter turning on it. */}
      <svg
        className={cn("animate-spin text-ink-primary", sizeClasses[size])}
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
        />
      </svg>
      <span className="sr-only">{tCommon("loading")}</span>
    </div>
  );
}
