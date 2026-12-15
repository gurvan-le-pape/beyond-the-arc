// apps/frontend/shared/components/domain/EntityBadges.tsx
"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Badge } from "@/shared/components/primitives/Badge";
import type { CompetitionLevel } from "@/shared/constants/competitionLevels";
import type { Gender } from "@/shared/constants/genders";

interface EntityBadgesProps {
  readonly category?: string | null;
  readonly gender?: Gender | null;
  readonly division?: number | null;
  /** Pre-formatted pool label (e.g. "Pool A" or a pool name). */
  readonly poolLabel?: string | null;
  readonly level?: CompetitionLevel | null;
  /**
   * On a band tinted in the level's colour (a list card's header): the level
   * badge inverts its colours so it stands out from the band.
   */
  readonly onTint?: boolean;
  /** Extra badges after the cluster, e.g. a player position. */
  readonly children?: ReactNode;
}

/**
 * The category / gender / division / pool / level badges of a team, player or
 * match, on its list card and its detail header. An absent entry renders
 * nothing. The caller lays them out.
 */
export function EntityBadges({
  category,
  gender,
  division,
  poolLabel,
  level,
  onTint = false,
  children,
}: EntityBadgesProps) {
  const tCommon = useTranslations("common");
  const tCompetitions = useTranslations("competitions");

  return (
    <>
      {category && (
        <Badge variant="category" size="sm">
          {category}
        </Badge>
      )}
      {gender && (
        <Badge variant={gender} size="sm">
          {tCommon(`gender.${gender}`)}
        </Badge>
      )}
      {typeof division === "number" && (
        <Badge variant="division" size="sm">
          {tCompetitions("divisionWithValue", { value: division })}
        </Badge>
      )}
      {poolLabel && (
        <Badge variant="pool" size="sm">
          {poolLabel}
        </Badge>
      )}
      {level && (
        <Badge variant={onTint ? `${level}-on-header` : level} size="sm">
          {tCommon(`competition.levels.${level}Short`)}
        </Badge>
      )}
      {children}
    </>
  );
}
