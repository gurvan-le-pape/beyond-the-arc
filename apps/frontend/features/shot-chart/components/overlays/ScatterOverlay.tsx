// apps/frontend/features/shot-chart/components/overlays/ScatterOverlay.tsx
import type { ShotEvent } from "@/shared/types/ShotEvent";

import { ShotGlyph } from "./ShotGlyph";

interface ScatterOverlayProps {
  /** The shots to plot; each is drawn individually rather than binned. */
  readonly shots: ShotEvent[];
  /** Court units to SVG pixels, horizontally. */
  readonly xScale: (x: number) => number;
  /** Court units to SVG pixels, vertically. */
  readonly yScale: (y: number) => number;
}

/** One {@link ShotGlyph} per shot. */
export function ScatterOverlay({ shots, xScale, yScale }: ScatterOverlayProps) {
  return (
    <g>
      {shots.map((shot, index) => (
        <ShotGlyph
          // ShotEvent carries no id, so the index is part of the key: two made
          // free throws are taken from the same spot and would otherwise
          // collide on `x-y-made`.
          key={`${index}-${shot.x}-${shot.y}-${shot.made}`}
          made={shot.made}
          cx={xScale(shot.x)}
          cy={yScale(shot.y)}
          r={6}
        />
      ))}
    </g>
  );
}
