// apps/frontend/shared/components/feedback/NoMatch.tsx
import type { ReactNode } from "react";

interface NoMatchProps {
  /** What was searched for and found nothing, from the caller's namespace. */
  readonly children: ReactNode;
}

/**
 * The line that replaces a list a search has emptied: "No department matches
 * “zzz”." Not an `EmptyState`, which says there is nothing at all; here the
 * list has items and the search left none of them.
 */
export function NoMatch({ children }: NoMatchProps) {
  return <p className="py-12 text-center text-text-secondary">{children}</p>;
}
