// src/frontend/features/shot-chart/components/headers/ScatterHeader.tsx
import { useTranslations } from "next-intl";

import { Text } from "@/shared/components/typography/Text";

import { ShotGlyph } from "../overlays/ShotGlyph";

/** The scatter chart's legend: one {@link ShotGlyph} of each kind, as drawn on the court. */
export function ScatterHeader() {
  const t = useTranslations("common");
  const entries = [
    { made: true, label: t("shotChart.madeLabel") },
    { made: false, label: t("shotChart.missedLabel") },
  ];

  return (
    <div className="flex items-center gap-8 mb-2 ml-2">
      {entries.map(({ made, label }) => (
        <span key={label} className="flex items-center gap-1.5">
          <svg width={16} height={16} aria-hidden="true">
            <ShotGlyph made={made} cx={8} cy={8} r={6} />
          </svg>
          <Text variant="caption" as="span" className="text-text-heading">
            {label}
          </Text>
        </span>
      ))}
    </div>
  );
}
