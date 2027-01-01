import type { ErrorEvent } from "@sentry/nextjs";
import * as Sentry from "@sentry/nextjs";
import { afterEach, describe, expect, it } from "vitest";

import { onRequestError } from "./instrumentation";
import { sentryOptions } from "./sentry.options";

describe("sentryOptions", () => {
  afterEach(() => Sentry.close());

  // Next hands the hook no body, so there is none to plant.
  it("reports a failed request without anything about the visitor", async () => {
    const events: ErrorEvent[] = [];
    Sentry.init({
      ...sentryOptions,
      beforeSend: (event) => {
        events.push(event);
        return null;
      },
      // Sentry also counts the events dropped here, and would send that count over the network.
      transport: () => ({
        send: () => Promise.resolve({}),
        flush: () => Promise.resolve(true),
      }),
    });

    onRequestError(
      new Error("planted"),
      {
        path: "/en?q=secret",
        method: "GET",
        headers: {
          host: "site.test",
          "cf-connecting-ip": "203.0.113.7",
          "x-forwarded-for": "203.0.113.7",
          cookie: "session=secret",
        },
      },
      { routerKind: "App Router", routePath: "/[locale]", routeType: "render" },
    );
    await Sentry.flush();

    expect(events).toHaveLength(1);
    expect(events[0]?.user?.ip_address).toBeUndefined();
    expect(events[0]?.request).toEqual({ method: "GET" });
    expect(events[0]?.contexts?.nextjs?.request_path).toBe("/en");
  });
});
