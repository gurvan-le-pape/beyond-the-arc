// apps/frontend/features/matches/components/detail/match-body/MatchNotice.tsx
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Section } from "@/shared/components/blocks/Section";
import { Text } from "@/shared/components/typography/Text";

interface MatchNoticeProps {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly children: ReactNode;
}

/**
 * Stands in for the stats and events of a match that has none to show: one
 * titled section with an icon beside a sentence saying why.
 */
export function MatchNotice({ icon: Icon, title, children }: MatchNoticeProps) {
  return (
    <Section title={title}>
      <div className="flex items-start gap-3">
        <Icon
          className="w-5 h-5 mt-0.5 shrink-0 text-text-secondary"
          aria-hidden="true"
        />
        <Text variant="body">{children}</Text>
      </div>
    </Section>
  );
}
