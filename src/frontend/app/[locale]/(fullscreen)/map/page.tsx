// src/frontend/app/[locale]/(fullscreen)/map/page.tsx
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { clubsService } from "@/features/organizations/clubs/api/clubs.service";
import { ClubsMap } from "@/features/organizations/clubs/components/map/clubs-map";
import { committeesService } from "@/features/organizations/committees/api/committees.service";
import { leaguesService } from "@/features/organizations/leagues/api/leagues.service";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { Text } from "@/shared/components/typography/Text";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";

/**
 * Metadata for the clubs map.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "clubs" });

  return {
    title: tMeta("map.pageTitle"),
    description: tMeta("map.description"),
  };
}

async function MapPage({ params }: LocalePageProps) {
  // Locale passed explicitly rather than left to next-intl's request fallback:
  // this page never calls `setRequestLocale`, and the fallback reads `headers()`.
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "clubs" });

  // Regions are the leagues, departments the committees; each carries its
  // club count for the map's labels.
  const [initialRegions, initialDepartments, initialClubs] = await Promise.all([
    leaguesService.getAll(),
    committeesService.getAll(),
    clubsService.getAllClubs(),
  ]).catch(handleServerError);

  // The header and the viewport-height shell come from `(fullscreen)/layout.tsx`;
  // this page contributes the `main` the map fills.
  return (
    <main id="main-content" className="flex-1 relative">
      {/* The map is the page; this is the document's heading. */}
      <Text variant="pageTitle" className="sr-only">
        {t("map.pageTitle")}
      </Text>

      <ClubsMap
        initialRegions={initialRegions}
        initialDepartments={initialDepartments}
        initialClubs={initialClubs}
      />
    </main>
  );
}

// Rendered per request: the image build has no backend to prerender against.
// The three datasets behind it are cached for 24h by `request` — including
// the 990 KB /clubs/all payload — so a render here is a cache read, not three
// queries.
export const dynamic = "force-dynamic";

export default withServerErrorState(MapPage);
