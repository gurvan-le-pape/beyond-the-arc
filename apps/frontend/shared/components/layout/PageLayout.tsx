// apps/frontend/shared/components/layout/PageLayout.tsx
import { Text } from "@/shared/components/typography/Text";
import { cn } from "@/shared/utils/cn";

interface PageLayoutProps {
  children: React.ReactNode;
  contentClassName?: string;
  centered?: boolean;
  /**
   * When true, `main` has no padding — sections inside are responsible for
   * their own horizontal spacing, allowing borders/dividers to bleed to the
   * edges of the shared max-w-7xl column (e.g. the Home page's bento layout).
   * Content is still capped at max-w-7xl, same as the default layout.
   */
  edgeToEdge?: boolean;
  /**
   * The page's heading, heard by screen readers and not shown — for a page
   * whose header section and first component already name it on screen, so
   * the document still opens on a level-1 heading. It sits outside the
   * content column, so it takes no slot in the column's spacing.
   */
  hiddenTitle?: string;
}

/**
 * The `<main>` landmark and the shared content column — exactly one per route.
 * Carries `id="main-content"`, the target of the header's skip link.
 *
 * Header, footer and the page background come from the route-group layout
 * (`(chrome)/layout.tsx`), not from here, so that `error.tsx` and
 * `not-found.tsx` render inside the shell instead of replacing it. Render this
 * from `app/` page files and from route boundaries; never from a feature
 * component, which would nest a second `main` inside the page's own.
 *
 * @example
 * // Default layout
 * <PageLayout>...</PageLayout>
 *
 * // Vertically centered (error pages, selection screens)
 * <PageLayout centered>...</PageLayout>
 *
 * // Custom max-width
 * <PageLayout contentClassName="max-w-4xl">...</PageLayout>
 *
 * // Full-bleed sections within the standard max-w-7xl column
 * <PageLayout edgeToEdge>...</PageLayout>
 *
 * // A heading only screen readers hear
 * <PageLayout hiddenTitle={t("title")}>...</PageLayout>
 */
export const PageLayout = ({
  children,
  contentClassName,
  centered,
  edgeToEdge,
  hiddenTitle,
}: PageLayoutProps) => (
  <main
    id="main-content"
    className={cn(
      "flex-grow",
      edgeToEdge ? "" : "min-h-[70vh] px-4 py-12 sm:px-6 lg:px-8",
      centered ? "flex flex-col items-center justify-center" : "",
    )}
  >
    {hiddenTitle !== undefined && (
      <Text variant="pageTitle" className="sr-only">
        {hiddenTitle}
      </Text>
    )}
    <div
      className={cn(
        "max-w-7xl mx-auto w-full",
        edgeToEdge ? "" : "space-y-6",
        contentClassName,
      )}
    >
      {children}
    </div>
  </main>
);
