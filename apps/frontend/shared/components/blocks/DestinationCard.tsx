// apps/frontend/shared/components/blocks/DestinationCard.tsx
import { ArrowRight } from "lucide-react";

import { Badge } from "@/shared/components/primitives/Badge";
import { Card } from "@/shared/components/primitives/Card";
import { Text } from "@/shared/components/typography/Text";
import { cn } from "@/shared/utils/cn";

/** The sections a destination card can lead to, named by their tone. */
type DestinationTone =
  | "players"
  | "teams"
  | "matches"
  | "regional"
  | "departmental"
  | "clubs";

/** The border and arrow of each tone a destination can take. */
const TONES: Record<DestinationTone, { border: string; ink: string }> = {
  players: {
    border: "border-line-players hover:border-solid-players",
    ink: "text-ink-players",
  },
  teams: {
    border: "border-line-teams hover:border-solid-teams",
    ink: "text-ink-teams",
  },
  matches: {
    border: "border-line-matches hover:border-solid-matches",
    ink: "text-ink-matches",
  },
  regional: {
    border: "border-line-regional hover:border-solid-regional",
    ink: "text-ink-regional",
  },
  departmental: {
    border: "border-line-departmental hover:border-solid-departmental",
    ink: "text-ink-departmental",
  },
  clubs: {
    border: "border-line-clubs hover:border-solid-clubs",
    ink: "text-ink-clubs",
  },
};

interface DestinationCardProps {
  readonly href: string;
  /** The colour of the subject the card leads to. */
  readonly tone: DestinationTone;
  /** A short label in the tone: the subject's name or its count. */
  readonly badge: string;
  readonly title: string;
  readonly description: string;
}

/**
 * A card that leads to one section of the site: a badge and an arrow in the
 * section's tone, a title and one line of description. Pages that offer a few
 * ways in lay these side by side.
 */
export function DestinationCard({
  href,
  tone,
  badge,
  title,
  description,
}: DestinationCardProps) {
  const { border, ink } = TONES[tone];

  return (
    <Card href={href} className={cn("group flex flex-col gap-3", border)}>
      <div className="flex items-center justify-between">
        <Badge variant={tone} size="overline">
          {badge}
        </Badge>
        <ArrowRight
          aria-hidden
          className={cn(
            "w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5",
            ink,
          )}
        />
      </div>
      <Text variant="h3">{title}</Text>
      <Text variant="caption">{description}</Text>
    </Card>
  );
}
