// src/frontend/shared/components/domain/ListEntityCard.tsx
import type { ReactNode } from "react";

import { Card } from "@/shared/components/primitives/Card";
import { Dot } from "@/shared/components/primitives/Dot";
import type { CompetitionLevel } from "@/shared/constants/competition-levels";
import { cn } from "@/shared/utils/cn";

/**
 * Grid wrapper for lists of `ListEntityCard`s.
 *
 * The second column arrives at `xl`, later than the `md` used by the compact
 * card grids (championships, clubs, leagues, committees). That is deliberate,
 * not an oversight: this card carries a wrapping badge cluster and a stats row,
 * so below ~590px it reflows rather than truncates. Measured at 768px forced to
 * two columns, a match card grows from 177px tall to 351px — same rows on
 * screen, each one worse. The compact cards stay at 101–129px throughout and
 * are fine from `md`.
 */
export const LIST_ENTITY_CARD_GRID = "grid grid-cols-1 xl:grid-cols-2 gap-4";

/** A list card's colours for a competition level: tint, border, ink, badge and hover. */
const LEVEL_CARD_STYLES = {
  departmental: {
    bg: "bg-tint-departmental",
    border: "border-solid-departmental",
    text: "text-ink-departmental",
    badgeVariant: "departmental-on-header" as const,
    hover:
      "hover:border-line-departmental hover:shadow-[0_0_0_1px_rgb(var(--color-solid-departmental))]",
  },

  regional: {
    bg: "bg-tint-regional",
    border: "border-solid-regional",
    text: "text-ink-regional",
    badgeVariant: "regional-on-header" as const,
    hover:
      "hover:border-line-regional hover:shadow-[0_0_0_1px_rgb(var(--color-solid-regional))]",
  },

  national: {
    bg: "bg-tint-national",
    border: "border-solid-national",
    text: "text-ink-national",
    badgeVariant: "national-on-header" as const,
    hover:
      "hover:border-line-national hover:shadow-[0_0_0_1px_rgb(var(--color-solid-national))]",
  },

  default: {
    bg: "bg-surface-inset",
    border: "border-divide",
    text: "text-text-secondary",
    badgeVariant: "default" as const,
    hover: "hover:border-divide",
  },
} as const;

/** The card styles for a competition level, or the neutral default. */
export function getLevelCardStyles(level: CompetitionLevel | undefined) {
  return (level && LEVEL_CARD_STYLES[level]) || LEVEL_CARD_STYLES.default;
}

interface ListEntityCardProps {
  /** Where the card goes. Without one it is not a link. */
  readonly href?: string;
  /** The link's name; a card with no link is read from its own text. */
  readonly ariaLabel: string;
  /** Competition level, used for the level-tinted card chrome. */
  readonly level: CompetitionLevel | undefined;
  /** Header content after the status dot (title / date). */
  readonly headerLeft: ReactNode;
  /** Right-aligned badge cluster (see EntityCardBadges). */
  readonly badges: ReactNode;
  /** Card body. */
  readonly children: ReactNode;
}

/**
 * Shared shell for the teams / players / matches list cards: a level-tinted
 * linked card with a header (status dot + left content + badge cluster) over an
 * arbitrary body.
 */
export function ListEntityCard({
  href,
  ariaLabel,
  level,
  headerLeft,
  badges,
  children,
}: ListEntityCardProps) {
  const config = getLevelCardStyles(level);

  const className = cn(
    "group relative overflow-hidden",
    config.border,
    href !== undefined && config.hover,
  );
  const body = (
    <>
      <div
        className={cn(
          "flex items-center justify-between gap-3 flex-wrap",
          "px-5 py-3",
          "border-b border-white/5",
          config.bg,
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Dot size="lg" tone="heading" />
          {headerLeft}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">{badges}</div>
      </div>

      {children}
    </>
  );

  return href === undefined ? (
    <Card padding="none" className={className}>
      {body}
    </Card>
  ) : (
    <Card
      href={href}
      aria-label={ariaLabel}
      padding="none"
      className={className}
    >
      {body}
    </Card>
  );
}
