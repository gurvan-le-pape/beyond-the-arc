// apps/frontend/shared/components/feedback/LoadingBlock.tsx
import { Spinner } from "./Spinner";

/**
 * The spinner that stands in for a list, a table or a page section while it
 * loads: large, centred, with the room the content will take. Every such
 * region uses this one, so they all wait the same way.
 */
export function LoadingBlock() {
  return <Spinner size="lg" className="py-20" />;
}
