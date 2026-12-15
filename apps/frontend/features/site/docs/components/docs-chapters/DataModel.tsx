// apps/frontend/features/site/docs/components/docs-chapters/DataModel.tsx
"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { TransformComponent, TransformWrapper } from "react-zoom-pan-pinch";

import { Button } from "@/shared/components/primitives/Button";
import { buttonVariants } from "@/shared/components/primitives/buttonStyles";
import { Grid } from "@/shared/components/primitives/Grid";
import { Text } from "@/shared/components/typography/Text";
import { cn } from "@/shared/utils/cn";

/** Every table of the schema, from the federation down to the play. */
const DATABASE_TABLES = [
  { name: "Leagues", descKey: "docs.database.tables.leagues" },
  { name: "Committees", descKey: "docs.database.tables.committees" },
  { name: "Clubs", descKey: "docs.database.tables.clubs" },
  { name: "Championships", descKey: "docs.database.tables.championships" },
  { name: "Pools", descKey: "docs.database.tables.pools" },
  { name: "Teams", descKey: "docs.database.tables.teams" },
  { name: "Players", descKey: "docs.database.tables.players" },
  { name: "Matches", descKey: "docs.database.tables.matches" },
  { name: "MatchEvents", descKey: "docs.database.tables.matchEvents" },
] as const;

const DOWNLOAD_CLASS = cn(
  buttonVariants({ variant: "primary", size: "sm" }),
  "gap-1",
);

/**
 * The database chapter of the docs page: its intro, the zoomable ERD with
 * its downloads, and what each table holds.
 *
 * The diagram is a static asset, so a schema change updates the image
 * separately from this component and the two can drift.
 */
export function DataModel() {
  const t = useTranslations("landing");

  return (
    <div className="space-y-6">
      <Text variant="body">{t("docs.sections.database.content")}</Text>

      <div className="rounded-xl p-6 border border-divide">
        <div className="flex justify-between items-center mb-4">
          <Text variant="h3" as="h3">
            {t("docs.database.diagramTitle")}
          </Text>
          <div className="flex gap-2">
            <a href="/docs/data-model.pdf" download className={DOWNLOAD_CLASS}>
              <Download className="w-4 h-4" aria-hidden />
              PDF
            </a>
            <a href="/docs/data-model.svg" download className={DOWNLOAD_CLASS}>
              <Download className="w-4 h-4" aria-hidden />
              SVG
            </a>
          </div>
        </div>

        {/* The one fill in the chapter: the pan-and-zoom canvas is an
            interactive surface, like the map, and the fill marks where
            dragging and zooming apply. */}
        <div className="bg-surface-inset rounded-lg overflow-hidden">
          <TransformWrapper
            initialScale={0.8}
            minScale={0.2}
            maxScale={3}
            // Each wheel event scales by exp(step × |deltaY|), and a mouse
            // notch is a deltaY of about 100: at 0.001 one notch takes the
            // diagram from 0.8 to 0.9, where the library's 0.015 would jump
            // straight to the 3× cap.
            wheel={{ step: 0.001 }}
            centerOnInit
          >
            {({ zoomIn, zoomOut, resetTransform }) => (
              <>
                <div className="flex gap-2 mb-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onPress={() => zoomIn(0.1)}
                    aria-label={t("docs.database.zoomIn")}
                  >
                    +
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onPress={() => zoomOut(0.1)}
                    aria-label={t("docs.database.zoomOut")}
                  >
                    -
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onPress={() => resetTransform()}
                    aria-label={t("docs.reset")}
                  >
                    {t("docs.reset")}
                  </Button>
                </div>
                <TransformComponent
                  wrapperStyle={{
                    width: "100%",
                    height: "500px",
                    overflow: "hidden",
                  }}
                >
                  {/* SVG served as-is: next/image cannot optimize SVG without
                      dangerouslyAllowSVG, and this one is pan/zoomed by
                      react-zoom-pan-pinch at its intrinsic size. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/docs/data-model.svg"
                    alt={t("docs.database.diagramAlt")}
                  />
                </TransformComponent>
              </>
            )}
          </TransformWrapper>
        </div>
      </div>

      <div>
        <Text variant="h3" as="h3" className="mb-3">
          {t("docs.database.keyTables")}
        </Text>
        <Grid columns={{ base: 1, md: 2 }} gap={3}>
          {DATABASE_TABLES.map((table) => (
            <div
              key={table.name}
              className="p-3 rounded-xl border border-divide"
            >
              <code className="text-sm font-mono text-ink-primary block">
                {table.name}
              </code>
              <Text variant="caption" className="mt-1 block">
                {t(table.descKey)}
              </Text>
            </div>
          ))}
        </Grid>
      </div>
    </div>
  );
}
