// apps/frontend/shared/components/feedback/withServerErrorState.tsx
import * as Sentry from "@sentry/nextjs";
import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";

import { ServerErrorState } from "./ServerErrorState";

/**
 * Wraps a dynamic page's default export so a failed server-side fetch renders
 * `ServerErrorState` instead of throwing out of the render.
 *
 * **Never on an ISR page** (one that exports `revalidate`). Next would cache
 * the card like any other page, in place of the good copy, and serve it after
 * the backend is back. An ISR page lets the error out: Next then keeps the
 * last good copy and tries again within 30 s, and caches nothing for a page it has no
 * copy of. `withServerErrorState.spec.ts` checks it.
 *
 * **Why a wrapper and not an `error.tsx`.** A throw during the server render of
 * the shell reaches no `error.tsx`: those boundaries are React class components
 * and Fizz never calls `getDerivedStateFromError`. Next answers with an empty
 * document. A plain `try/catch` inside the page function *does* work, because
 * every one of this app's server fetches is awaited at the top of the page
 * before any JSX is returned — so catching there catches all of them. This
 * wrapper is that `try/catch`, written once.
 *
 * The trade-off it accepts, decided deliberately: the response is **200** with
 * a rendered error card rather than 500 with a blank body. A crawler is
 * told `noindex` by `ServerErrorState`; a backend outage is still alerted on,
 * by the blackbox probe against `/api/health` rather than by the frontend
 * returning 500.
 *
 * `unstable_rethrow` must come first in the catch. `notFound()` and `redirect()`
 * interrupt control flow by throwing, and several pages call them *after* a
 * fetch — swallowing those would turn every 404 into this card.
 *
 * Sentry is captured here because catching the error means Next's
 * `onRequestError` hook (wired to `Sentry.captureRequestError` in
 * `instrumentation.ts`) never sees it. A fetch failure has usually been
 * captured already, by `logger.error` in `handleServerError`; Sentry skips an
 * exception it has sent, so this capture only adds events for errors that did
 * not pass through there.
 *
 * Pair with `withServerErrorMetadata` on the same page: `generateMetadata`
 * runs as its own function and its throw is not caught by this.
 */
export function withServerErrorState<P extends object>(
  Page: (props: P) => Promise<ReactNode>,
): (props: P) => Promise<ReactNode> {
  return async function PageWithServerErrorState(props: P) {
    try {
      return await Page(props);
    } catch (error) {
      unstable_rethrow(error);

      Sentry.captureException(error);

      return <ServerErrorState />;
    }
  };
}
