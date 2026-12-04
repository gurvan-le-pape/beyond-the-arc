// src/frontend/features/shot-chart/components/variants/ShotModal.tsx
"use client";

import { Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";

import { ChartType } from "@/features/shot-chart/constants/chartTypes";
import {
  downloadPng,
  shotChartFileName,
} from "@/features/shot-chart/utils/downloadPng";
import { Button } from "@/shared/components/primitives/Button";
import { IconButton } from "@/shared/components/primitives/IconButton";
import { Text } from "@/shared/components/typography/Text";
import { useModalDialog } from "@/shared/hooks/useModalDialog";
import type { NamedEntity } from "@/shared/types/NamedEntity";
import type { ShotEvent } from "@/shared/types/ShotEvent";
import { logger } from "@/shared/utils/logger";

import { ShotChart } from "../shot-chart";

interface ShotModalProps {
  readonly open: boolean;
  readonly player: NamedEntity | null;
  readonly onClose: () => void;
  /** The open player's shots. */
  readonly shots: ShotEvent[];
  /** What the shots belong to, such as the match's `Matchup`. */
  readonly header: ReactNode;
}

/**
 * Full-screen shot-chart dialog for one player: the caller's header, scatter
 * chart, and a PNG download of the chart. The download button and the header
 * sit outside the capture ref: the PNG is the chart, not the scoreboard.
 */
export function ShotModal({
  open,
  player,
  onClose,
  shots,
  header,
}: ShotModalProps) {
  const tShotChart = useTranslations("shotChart");
  const tCommon = useTranslations("common");
  const dialogRef = useModalDialog(open, onClose);
  const chartRef = useRef<HTMLDivElement>(null);

  const handleDownload = () => {
    if (!chartRef.current || !player) return;
    downloadPng(chartRef.current, shotChartFileName(player.name)).catch(
      (error) => logger.error(error, "shotchart download"),
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 z-modal overflow-y-auto bg-backdrop m-0 max-w-none max-h-none w-full h-full p-4 sm:p-6 border-0 backdrop:bg-transparent open:flex justify-center"
    >
      {/* The card is the dialog's direct child, so a click on the padding
          around it targets the dialog itself and dismisses it. `my-auto`
          rather than `items-center` keeps a card taller than the screen
          scrollable from its top. */}
      {player && (
        <div className="relative w-full max-w-2xl h-fit sm:my-auto surface-subtle rounded-2xl shadow-2xl">
          {/* The match it happened in, beside the close button. */}
          <div className="flex items-start gap-3 border-b border-divide py-3 pl-5 pr-3">
            <div className="min-w-0 flex-1 pt-1">{header}</div>
            <IconButton
              variant="ghost"
              size="md"
              shape="circle"
              onPress={onClose}
              label={tCommon("close")}
            >
              <X />
            </IconButton>
          </div>

          {/* What the PNG download captures. */}
          <div
            ref={chartRef}
            className="px-6 pt-6 pb-6 bg-surface-inset rounded-b-2xl"
          >
            <Text
              variant="h3"
              className="mb-4 text-center text-ink-primary tracking-wide"
            >
              {tShotChart("title", { name: player.name })}
            </Text>

            <ShotChart shots={shots} chartType={ChartType.SCATTER} />
          </div>

          {/* Outside chartRef, so the PNG leaves the button out. */}
          <div className="flex justify-center py-4 bg-surface-inset rounded-b-2xl border-t border-divide">
            <Button
              variant="primary"
              size="lg"
              className="rounded-full gap-2"
              onPress={handleDownload}
            >
              <Download className="w-5 h-5" aria-hidden="true" />
              {tShotChart("download")}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
