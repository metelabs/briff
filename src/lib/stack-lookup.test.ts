import { afterEach, describe, expect, it, vi } from "vitest";

import { LOOKUPS_PER_HOUR, lookupAllowed } from "@/lib/auth/signup-limit";

import { checkGithubRepo } from "./stack-lookup";

afterEach(() => vi.unstubAllGlobals());

describe("picker lookups", () => {
  it("accepts a name unverified, without a request, once the user's hour is used up", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect(await checkGithubRepo("acme/tool", () => false)).toEqual({
      status: "unverified",
      name: "acme/tool",
    });
    expect(await checkGithubRepo("not a repo", () => false)).toEqual({ status: "invalid" });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("counts per user and frees the window after an hour", () => {
    const now = Date.now();
    for (let i = 0; i < LOOKUPS_PER_HOUR; i++) expect(lookupAllowed("u1", now)).toBe(true);
    expect(lookupAllowed("u1", now)).toBe(false);
    expect(lookupAllowed("u2", now)).toBe(true);
    expect(lookupAllowed("u1", now + 3_600_001)).toBe(true);
  });
});
