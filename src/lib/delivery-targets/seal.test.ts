import { describe, expect, it } from "vitest";

import { isSealed, open, seal } from "./seal";

const key = "k".repeat(32);
const scope = { orgId: "org-a", field: "url" } as const;
const url = "https://hooks.slack.com/services/T0/B0/x";

describe("sealed delivery target values", () => {
  it("opens what it sealed and never stores it in the clear", () => {
    const stored = seal(key, scope, url);
    expect(isSealed(stored)).toBe(true);
    expect(stored).not.toContain("slack");
    expect(seal(key, scope, url)).not.toBe(stored);
    expect(open(key, scope, stored)).toBe(url);
  });

  it("does not open with another key, org or column, or after a change", () => {
    const stored = seal(key, scope, url);
    expect(open("z".repeat(32), scope, stored)).toBeNull();
    expect(open(key, { ...scope, orgId: "org-b" }, stored)).toBeNull();
    expect(open(key, { ...scope, field: "secret" }, stored)).toBeNull();
    const flipped = stored.slice(0, 12) + (stored[12] === "A" ? "B" : "A") + stored.slice(13);
    expect(open(key, scope, flipped)).toBeNull();
    expect(open(key, scope, "enc1:short")).toBeNull();
  });

  it("reads a value stored before encryption as it is", () => {
    expect(open(key, scope, url)).toBe(url);
  });
});
