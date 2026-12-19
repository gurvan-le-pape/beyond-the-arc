// apps/frontend/features/matches/components/LiveBadge.tsx
import { useTranslations } from "next-intl";

import { Badge } from "@/shared/components/primitives/Badge";

interface LiveBadgeProps {
  readonly className?: string;
}

/**
 * Marks a match being played wherever its score is shown in a list: the score
 * so far alone, 54–50, reads as a final one.
 */
export function LiveBadge({ className }: LiveBadgeProps) {
  const tMatches = useTranslations("matches");

  return (
    <Badge variant="error" size="sm" className={className}>
      {tMatches("live")}
    </Badge>
  );
}
