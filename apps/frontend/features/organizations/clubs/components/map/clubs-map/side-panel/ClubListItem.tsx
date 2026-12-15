// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/ClubListItem.tsx
"use client";

import { memo } from "react";

import { ListItem } from "@/shared/components/primitives/ListItem";

import type { ClubBasic } from "../../../../types/ClubBasic";

interface ClubListItemProps {
  readonly club: ClubBasic;
  readonly onClick: (club: ClubBasic) => void;
}

/**
 * A single club row in the side panel list. Memoised so that narrowing the
 * search re-renders only the rows that change: the clubs that still match are
 * the same objects, and the click handler is stable.
 */
export const ClubListItem = memo(function ClubListItem({
  club,
  onClick,
}: ClubListItemProps) {
  return (
    <ListItem
      onClick={() => onClick(club)}
      title={club.name}
      description={[club.city, club.zipCode].filter(Boolean).join(" · ")}
    />
  );
});
