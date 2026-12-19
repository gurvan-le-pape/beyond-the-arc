// apps/frontend/features/matches/components/detail/live-matchup/useRefreshWhenFinished.ts
import { useEffect } from "react";

import { useRouter } from "@/navigation";

// The page's server data can be up to its 60 s revalidation period old, and
// the request that finds it stale only starts regenerating it. So the first
// refresh may come back with the page as it was, and it is asked for again.
const RETRY_MS = 20_000;
// Long enough for any regeneration; past it, the reader's own reload will do.
const MAX_ATTEMPTS = 10;

/**
 * Asks the server for the page again once a match the page shows as being
 * played has finished, until the page comes back as the finished match's.
 * That page replaces the component calling this, which ends the retries.
 *
 * @param isFinished - whether the match being followed has stopped being played
 */
export function useRefreshWhenFinished(isFinished: boolean) {
  const router = useRouter();

  useEffect(() => {
    if (!isFinished) return;
    router.refresh();
    let attempts = 1;
    const timer = setInterval(() => {
      attempts += 1;
      router.refresh();
      if (attempts >= MAX_ATTEMPTS) clearInterval(timer);
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [isFinished, router]);
}
