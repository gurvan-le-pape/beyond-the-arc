// apps/frontend/features/shot-chart/utils/getTooltipPosition.ts

/** The zone tooltip's largest box, and the gap it keeps from cursor and edges. */
const TOOLTIP = { width: 220, height: 110, gap: 12 };

/**
 * Places the zone tooltip below and right of the cursor, moved back inside
 * the viewport when it would overflow the right or bottom edge. Runs only on
 * a hover, so in the browser.
 *
 * @param x - cursor x in viewport pixels
 * @param y - cursor y in viewport pixels
 * @returns the tooltip's top-left corner in viewport pixels
 */
export function getTooltipPosition(
  x: number,
  y: number,
): { left: number; top: number } {
  const { width, height, gap } = TOOLTIP;
  const left = Math.min(x + gap, globalThis.innerWidth - width - gap);
  const top = Math.min(y + gap, globalThis.innerHeight - height - gap);
  return { left: Math.max(left, gap), top: Math.max(top, gap) };
}
