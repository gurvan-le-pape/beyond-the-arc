// apps/frontend/features/organizations/components/OrganizationLogo.tsx
import { ImageWithFallback } from "@/shared/components/primitives/ImageWithFallback";
import { formatNameToFileName } from "@/shared/utils/formatNameToFileName";

interface OrganizationLogoProps {
  /** Which `public/images/*` directory holds the logo. */
  readonly folder: "leagues" | "committees";
  /**
   * The federation's name for the organisation, which the shipped files are
   * named after through `formatNameToFileName`.
   */
  readonly name: string;
  /** `header` for a detail page's heading, `row` for a line of a list. */
  readonly size: "header" | "row";
}

/**
 * A league's or committee's logo: `/images/{folder}/{file name}.webp`, or the
 * folder's default crest when no file matches. Renaming an organisation
 * upstream therefore swaps its logo for the default silently, until the asset
 * is renamed alongside it. Decorative: the name is always written beside it.
 */
export function OrganizationLogo({
  folder,
  name,
  size,
}: OrganizationLogoProps) {
  const src = `/images/${folder}/${formatNameToFileName(name)}.webp`;
  const fallback = `/images/${folder}/defaultLogo.30cc7520.svg`;

  if (size === "row") {
    return (
      <ImageWithFallback
        src={src}
        alt=""
        fallback={fallback}
        className="w-9 h-9 flex-shrink-0 object-contain"
      />
    );
  }
  return (
    <div className="w-20 h-20 md:w-24 md:h-24 flex-shrink-0">
      <ImageWithFallback
        src={src}
        alt=""
        fallback={fallback}
        className="w-full h-full object-contain"
        loading="eager"
      />
    </div>
  );
}
