// apps/frontend/shared/utils/cn.ts
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge knows only Tailwind's own scales, so every custom key in
 * `tailwind.config.js` (`theme.extend.fontSize`, `.boxShadow`, `.animation`, `.zIndex`) is
 * listed here, or two conflicting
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
      text: ["2xs"],
      shadow: ["card", "card-hover"],
      animate: [
        "fade-in",
        "fade-out",
        "slide-up",
        "slide-down",
        "popover-in",
        "popover-out",
        "sheet-in",
        "sheet-out",
        "bar-grow",
      ],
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
            "tooltip",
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
 * cn('shadow-card', 'shadow-none')  // shadow-none wins — see above
 *
 * @param inputs - class values in cascade order — a later conflicting utility wins
 * @returns one merged class string, deduplicated by Tailwind group
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
