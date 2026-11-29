// src/frontend/shared/utils/cn.ts
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge knows only Tailwind's own scales, so every custom key in
 * `tailwind.config.js` (`theme.extend.borderRadius`, `.boxShadow`,
 * `.animation`, `.spacing`, `.zIndex`) is listed here, or two conflicting
 * classes both stay and CSS source order picks the winner. `cn.spec.ts` reads
 * the config and fails on a key missing here.
 *
 * tailwind-merge 3.x targets Tailwind v4 while this project is on v3; the
 * two agree on every class used here. Re-check before adopting a class from a
 * v3/v4 rename pair (`outline-none`/`outline-hidden`, `shadow-sm`/`shadow-xs`).
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["card", "button", "input"],
      shadow: ["card", "card-hover"],
      animate: [
        "fade-in",
        "slide-up",
        "slide-down",
        "popover-in",
        "popover-out",
        "bar-grow",
      ],
      spacing: ["sidebar", "panel", "panel-lg", "panel-xl"],
    },
    // z-index has no theme scale in tailwind-merge, so its names extend the group.
    classGroups: {
      z: [
        {
          z: [
            "raised",
            "dropdown",
            "header",
            "backdrop",
            "drawer",
            "modal",
            "skip",
          ],
        },
      ],
    },
  },
});

/**
 * Joins class names with clsx, then lets the later of two conflicting Tailwind
 * utilities win.
 *
 * @example
 * cn('px-4', 'py-2', condition && 'bg-blue-500')
 * cn('px-4', 'px-6')                 // px-6 wins
 * cn('rounded-button', 'rounded-full') // rounded-full wins — see above
 *
 * @param inputs - class values in cascade order — a later conflicting utility wins
 * @returns one merged class string, deduplicated by Tailwind group
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
