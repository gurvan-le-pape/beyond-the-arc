// apps/frontend/features/site/docs/components/docs-quick-links/index.tsx
import { BookOpen, ExternalLink, Github, Mail } from "lucide-react";
import { useTranslations } from "next-intl";

import { Grid } from "@/shared/components/primitives/Grid";
import {
  API_DOCS_URL,
  CONTACT_MAILTO,
  GITHUB_REPO_URL,
} from "@/shared/constants/externalLinks";

import { DocsQuickLinkCard } from "./DocsQuickLinkCard";

/**
 * The three shortcuts above the chapters: the source, the API reference and
 * the contact address. The data model's downloads sit with its diagram.
 */
export function DocsQuickLinks() {
  const t = useTranslations("landing");

  return (
    <div className="mb-12">
      <Grid columns={{ base: 1, md: 3 }} gap={4}>
        <DocsQuickLinkCard
          href={GITHUB_REPO_URL}
          icon={Github}
          label={t("docs.quickLinks.github")}
          sub={t("docs.quickLinks.viewSource")}
          external
          trailIcon={ExternalLink}
        />
        <DocsQuickLinkCard
          href={API_DOCS_URL}
          icon={BookOpen}
          label={t("docs.quickLinks.apiDocs")}
          sub={t("docs.quickLinks.swagger")}
          external
          trailIcon={ExternalLink}
        />
        <DocsQuickLinkCard
          href={CONTACT_MAILTO}
          icon={Mail}
          label={t("docs.quickLinks.contact")}
          sub={t("docs.quickLinks.getHelp")}
        />
      </Grid>
    </div>
  );
}
