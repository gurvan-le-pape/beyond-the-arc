// apps/frontend/styles/contrast.mts

/** An sRGB colour as 0–255 channels. */
export type Rgb = readonly [number, number, number];

/**
 * WCAG 2 relative luminance of an sRGB colour.
 *
 * @param rgb - the colour's 0–255 channels
 * @returns the luminance, from 0 (black) to 1 (white)
 */
export function luminance([r, g, b]: Rgb): number {
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * WCAG 2 contrast ratio between two colours, in either order.
 *
 * @param a - one colour
 * @param b - the other
 * @returns the ratio, from 1 to 21
 */
export function contrast(a: Rgb, b: Rgb): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
