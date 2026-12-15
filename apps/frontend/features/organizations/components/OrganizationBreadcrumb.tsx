// apps/frontend/features/organizations/components/OrganizationBreadcrumb.tsx
import { useTranslations } from "next-intl";

import { Breadcrumb } from "@/shared/components/navigation/Breadcrumb";

interface OrganizationBreadcrumbProps {
  /** Which directory the page belongs to. */
  readonly kind: "leagues" | "committees" | "clubs";
  /** The organisation a detail page shows; a directory page leaves it out. */
  readonly current?: string;
}

/**
 * The trail above an organisations page: Organizations, then the directory,
 * then the organisation when the page shows one. `Breadcrumb` makes the last
 * item the current page.
 */
export function OrganizationBreadcrumb({
  kind,
  current,
}: OrganizationBreadcrumbProps) {
  const t = useTranslations("organizations");

  return (
    <Breadcrumb
      items={[
        { label: t("breadcrumb"), href: "/organizations" },
        { label: t(`${kind}.label`), href: `/organizations/${kind}` },
        ...(current === undefined ? [] : [{ label: current }]),
      ]}
    />
  );
}
