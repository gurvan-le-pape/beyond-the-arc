// apps/frontend/shared/components/blocks/stat-comparison/MirroredValue.tsx
import { cn } from "@/shared/utils/cn";

import { SIDE_CLASSES } from "./sideClasses";

interface MirroredValueProps {
  readonly value: string | number;
  readonly side: "A" | "B";
  readonly won: boolean;
  readonly delayMs: number;
  readonly align: "left" | "right";
}

/**
 * One side's value in a mirrored row. The winner's is in its side's colour,
 * over a pill that grows in 300ms after `delayMs`, so the value settles
 * before its pill moves.
 */
export function MirroredValue({
  value,
  side,
  won,
  delayMs,
  align,
}: MirroredValueProps) {
  const classes = SIDE_CLASSES[side];

  return (
    <div className={align === "right" ? "text-right" : "text-left"}>
      <span
        className={cn(
          "inline-block text-sm tabular-nums transition-colors duration-300",
          won ? classes.text : "text-text-body",
          "font-bold",
        )}
      >
        {value}
      </span>
      <div
        className={cn(
          "h-1.5 rounded-full mt-1 transition-all duration-500",
          "animate-bar-grow motion-reduce:animate-none",
          won ? classes.bg : "bg-transparent",
        )}
        style={{
          width: won ? "100%" : "0%",
          animationDuration: "500ms",
          animationDelay: `${delayMs + 300}ms`,
          transitionDelay: `${delayMs + 300}ms`,
        }}
      />
    </div>
  );
}
