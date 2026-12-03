// src/frontend/features/shot-chart/components/legends/HotspotsLegend.tsx
import { useTranslations } from "next-intl";

import { SHOT_COLOR_SCALE } from "@/features/shot-chart/constants/colorScales";
import { Text } from "@/shared/components/typography/Text";

const GRADIENT_STEPS = 32;
/** The colour scale sampled into CSS gradient stops, from none to most. */
const GRADIENT = Array.from({ length: GRADIENT_STEPS }, (_, i) =>
  SHOT_COLOR_SCALE(i / (GRADIENT_STEPS - 1)),
).join(",");

interface HotspotsLegendProps {
  readonly maxValue: number;
}

/**
 * The colour legend of the hotspots chart: the gradient from no shot to the
 * busiest zone.
 *
 * Only the two ends are labelled. A middle tick would be a rounded count
 * printed at an exact midpoint: with a maximum of 3, "2" where the colour
 * means 1.5.
 */
export function HotspotsLegend({ maxValue }: HotspotsLegendProps) {
  const t = useTranslations("shotChart");

  return (
    <div className="flex flex-col gap-3 w-full mb-3">
      {/* Names the quantity the colour encodes. On hotspots the zone labels
          print FG%, a different quantity from the fill — without this, the two
          are indistinguishable. */}
      <Text variant="caption" as="p" className="text-text-secondary">
        {t("colorMeaning")}
      </Text>

      <div className="flex items-center gap-3 w-full">
        <Text variant="caption" as="span" className="font-medium shrink-0">
          {t("low")}
        </Text>
        <div className="flex flex-col flex-1 min-w-0 gap-0.5">
          <div
            className="w-full h-4 rounded shadow-sm"
            style={{ background: `linear-gradient(to right, ${GRADIENT})` }}
          />
          <div className="flex justify-between text-[11px] text-text-secondary px-0.5">
            <span>0</span>
            <span>{maxValue}</span>
          </div>
        </div>
        <Text variant="caption" as="span" className="font-medium shrink-0">
          {t("high")}
        </Text>
      </div>
    </div>
  );
}
