// apps/frontend/features/shot-chart/components/variants/SeasonShotChart.tsx

import { ChartType } from "@/features/shot-chart/constants/chartTypes";
import { Section } from "@/shared/components/blocks/Section";
import { Text } from "@/shared/components/typography/Text";
import type { ShotEvent } from "@/shared/types/ShotEvent";

import { ShotChart } from "../shot-chart";

interface SeasonShotChartProps {
  readonly shots: ShotEvent[];
  readonly title?: string;
  readonly description?: string;
}

/** The shot chart on a player or team page: a season's shots, always as hotspots, so those pages do not choose a chart type. */
export function SeasonShotChart({
  shots,
  title,
  description,
}: SeasonShotChartProps) {
  return (
    <Section title={title}>
      <div className="w-full max-w-md mx-auto">
        <ShotChart chartType={ChartType.HOTSPOTS} shots={shots} />
        {description && (
          <Text variant="caption" className="mt-4 text-center">
            {description}
          </Text>
        )}
      </div>
    </Section>
  );
}
