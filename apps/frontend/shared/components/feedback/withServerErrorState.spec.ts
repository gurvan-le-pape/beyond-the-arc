// apps/frontend/shared/components/feedback/withServerErrorState.spec.ts
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const appDir = path.resolve(__dirname, "../../../app");
const isrPages = globSync("**/page.tsx", { cwd: appDir }).filter((page) =>
  readFileSync(path.join(appDir, page), "utf8").includes(
    "export const revalidate",
  ),
);

describe("ISR pages", () => {
  it("are found", () => {
    expect(isrPages).not.toEqual([]);
  });

  // Next caches what an ISR page returns: a wrapped one saves its error card
  // over the good copy, and serves it after the backend is back.
  it.each(isrPages)("%s lets a failed fetch throw", (page) => {
    expect(readFileSync(path.join(appDir, page), "utf8")).not.toMatch(
      /withServerError(State|Metadata)/,
    );
  });
});
