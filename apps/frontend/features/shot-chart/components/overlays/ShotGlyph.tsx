// apps/frontend/features/shot-chart/components/overlays/ShotGlyph.tsx

interface ShotGlyphProps {
  /** A make draws a circle, a miss a cross. */
  readonly made: boolean;
  /** Centre, in SVG pixels. */
  readonly cx: number;
  /** Centre, in SVG pixels. */
  readonly cy: number;
  /** The circle's radius, and the half-length of the cross's arms. */
  readonly r: number;
}

/**
 * One shot's mark: a circle for a make, a cross for a miss, in the
 * `event-made` / `event-miss` colours. The scatter overlay draws one per shot
 * and the scatter legend draws one of each, so the legend shows the marks it
 * explains.
 */
export function ShotGlyph({ made, cx, cy, r }: ShotGlyphProps) {
  if (made) {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        className="stroke-event-made"
        strokeWidth={1}
      />
    );
  }
  return (
    <path
      d={`M ${cx - r},${cy - r} L ${cx + r},${cy + r} M ${cx - r},${cy + r} L ${cx + r},${cy - r}`}
      className="stroke-event-miss"
      strokeWidth={2}
    />
  );
}
