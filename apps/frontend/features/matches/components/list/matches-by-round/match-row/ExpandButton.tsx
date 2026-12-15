// apps/frontend/features/matches/components/list/matches-by-round/match-row/ExpandButton.tsx
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslations } from "next-intl";

import { IconButton } from "@/shared/components/primitives/IconButton";

interface ExpandButtonProps {
  readonly expanded: boolean;
  readonly onToggle: () => void;
}

/** The chevron that opens a match row's box score. */
export function ExpandButton({ expanded, onToggle }: ExpandButtonProps) {
  const tMatches = useTranslations("matches");

  return (
    <IconButton
      size="sm"
      onPress={onToggle}
      aria-expanded={expanded}
      label={
        expanded ? tMatches("hideMatchDetails") : tMatches("viewMatchDetails")
      }
    >
      {expanded ? <ChevronUp /> : <ChevronDown />}
    </IconButton>
  );
}
