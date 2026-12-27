// apps/frontend/instrumentation.spec.ts
import { SharedCacheControls } from "next/dist/server/lib/incremental-cache/shared-cache-controls.external";
import { afterEach, describe, expect, it, vi } from "vitest";

import { register } from "./instrumentation";

vi.mock("@sentry/nextjs", () => ({
  init: vi.fn(),
  captureRequestError: vi.fn(),
}));

describe("register", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps Next from remembering every ISR page served", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const controls = SharedCacheControls["cacheControls"];
    controls.set("/en/players/1", { revalidate: 60, expire: undefined });

    await register();
    controls.set("/en/players/2", { revalidate: 60, expire: undefined });

    expect(controls.size).toBe(0);
  });
});
