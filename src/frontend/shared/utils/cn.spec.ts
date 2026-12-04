// src/frontend/shared/utils/cn.spec.ts
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { cn } from "./cn";

const require = createRequire(import.meta.url);
const { theme } = require("../../tailwind.config.js") as {
  theme: { extend: Record<string, Record<string, unknown>> };
};

/** Each custom scale in tailwind.config.js, its class prefix, and a stock class of the same group. */
const SCALES = [
  { scale: "fontSize", prefix: "text", stock: "text-xs" },
  { scale: "boxShadow", prefix: "shadow", stock: "shadow-none" },
  { scale: "animation", prefix: "animate", stock: "animate-none" },
  { scale: "zIndex", prefix: "z", stock: "z-0" },
] as const;

describe("cn", () => {
  it("lets the later of two conflicting utilities win", () => {
    expect(cn("px-4", "px-6")).toBe("px-6");
  });

  it("keeps a custom font size beside a text colour", () => {
    expect(cn("text-2xs", "text-text-secondary")).toBe(
      "text-2xs text-text-secondary",
    );
  });

  describe.each(SCALES)("custom $scale keys", ({ scale, prefix, stock }) => {
    it.each(Object.keys(theme.extend[scale]))(
      `${prefix}-%s conflicts with ${stock}`,
      (key) => {
        expect(cn(`${prefix}-${key}`, stock)).toBe(stock);
        expect(cn(stock, `${prefix}-${key}`)).toBe(`${prefix}-${key}`);
      },
    );
  });
});
