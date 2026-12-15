// apps/frontend/features/site/docs/components/docs-quick-links/DocsQuickLinkCard.tsx
import type { LucideIcon } from "lucide-react";

import { Card } from "@/shared/components/primitives/Card";
import { Text } from "@/shared/components/typography/Text";

interface DocsQuickLinkCardProps {
  readonly href: string;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly sub: string;
  /** Opens in a new tab, with `noopener`. */
  readonly external?: boolean;
  /** Drawn at the end of the tile, e.g. an arrow for an external link. */
  readonly trailIcon?: LucideIcon;
}

/**
 * A shortcut tile in the docs index.
 */
export function DocsQuickLinkCard({
  href,
  icon: Icon,
  label,
  sub,
  external,
  trailIcon: TrailIcon,
}: DocsQuickLinkCardProps) {
  return (
    <Card
      href={href}
      external={external}
      padding="sm"
      className="flex items-center gap-3"
    >
      <Icon className="w-6 h-6 text-text-body" aria-hidden />
      <div className="flex flex-col">
        <Text variant="label">{label}</Text>
        <Text variant="caption">{sub}</Text>
      </div>
      {TrailIcon && (
        <TrailIcon className="w-4 h-4 ml-auto text-text-muted" aria-hidden />
      )}
    </Card>
  );
}
