// src/frontend/features/site/home/components/HomeListHeading.tsx
import { Text } from "@/shared/components/typography/Text";

interface HomeListHeadingProps {
  /** Referenced by the section's `aria-labelledby`. */
  readonly id: string;
  readonly children: string;
  /** A rule under the heading, for a band whose content has none of its own. */
  readonly divided?: boolean;
}

/**
 * The small overline heading of a home band that is a list (the competition
 * levels, the explore shortcuts). The bands that feature one thing (the map,
 * the latest round) carry an eyebrow and an `h2` title instead.
 */
export function HomeListHeading({
  id,
  children,
  divided = false,
}: HomeListHeadingProps) {
  return (
    <div
      className={
        divided ? "px-6 pt-7 pb-2 border-b border-divide" : "px-6 pt-7 pb-2"
      }
    >
      <Text variant="overline" as="h2" id={id}>
        {children}
      </Text>
    </div>
  );
}
