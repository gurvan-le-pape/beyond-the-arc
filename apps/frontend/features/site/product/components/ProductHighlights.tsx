// apps/frontend/features/site/product/components/ProductHighlights.tsx
import { Globe2, MonitorSmartphone, SunMoon } from "lucide-react";
import { useTranslations } from "next-intl";

import { IconHighlight } from "@/shared/components/blocks/IconHighlight";
import { Card } from "@/shared/components/primitives/Card";
import { Grid } from "@/shared/components/primitives/Grid";

/**
 * “Also on the site”: the qualities that hold on every page rather than
 * belonging to one feature — two languages, three themes, any screen width.
 * Copy comes from `landing.product.highlights`.
 */
export function ProductHighlights() {
  const t = useTranslations("landing.product");

  return (
    <Card padding="lg" heading={t("highlightsTitle")}>
      <Grid columns={{ base: 1, md: 3 }} gap={6}>
        <IconHighlight
          icon={Globe2}
          title={t("highlights.i18n.title")}
          description={t("highlights.i18n.description")}
        />
        <IconHighlight
          icon={SunMoon}
          title={t("highlights.themes.title")}
          description={t("highlights.themes.description")}
        />
        <IconHighlight
          icon={MonitorSmartphone}
          title={t("highlights.responsive.title")}
          description={t("highlights.responsive.description")}
        />
      </Grid>
    </Card>
  );
}
