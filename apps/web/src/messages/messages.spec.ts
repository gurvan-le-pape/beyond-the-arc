import { describe, expect, it } from "vitest";

import { messages } from ".";

describe("messages", () => {
  it("has the same keys in both languages, none empty", () => {
    expect(Object.keys(messages.fr)).toEqual(Object.keys(messages.en));
    for (const words of Object.values(messages)) {
      expect(Object.values(words)).not.toContain("");
    }
  });
});
