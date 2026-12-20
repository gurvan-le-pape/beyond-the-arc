// apps/frontend/shared/components/domain/RankMove.tsx
import { ArrowDown, ArrowUp } from "lucide-react";

interface RankMoveProps {
  readonly rank: number;
  readonly officialRank: number;
}

/**
 * Which way a team has moved, as it stands, from its rank in the official
 * table: an arrow up or down, nothing when it has not moved. The arrow is
 * hidden from screen readers, so the caller says the move in words, where
 * one will hear it: in a table, the row link's name.
 */
export function RankMove({ rank, officialRank }: RankMoveProps) {
  if (rank === officialRank) return null;

  const isUp = rank < officialRank;
  const Arrow = isUp ? ArrowUp : ArrowDown;
  return (
    <Arrow
      aria-hidden="true"
      className={`ml-1 inline h-3.5 w-3.5 ${isUp ? "text-ink-success" : "text-ink-error"}`}
    />
  );
}
