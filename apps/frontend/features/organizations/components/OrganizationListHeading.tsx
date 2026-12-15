// apps/frontend/features/organizations/components/OrganizationListHeading.tsx
import { Text } from "@/shared/components/typography/Text";

interface OrganizationListHeadingProps {
  readonly title: string;
  /** One line under the title: what the directory holds. */
  readonly summary: string;
}

/** The heading of an organisations directory: its title and a summary line. */
export function OrganizationListHeading({
  title,
  summary,
}: OrganizationListHeadingProps) {
  return (
    <div className="space-y-1">
      <Text variant="pageTitle">{title}</Text>
      <Text variant="caption" as="p">
        {summary}
      </Text>
    </div>
  );
}
