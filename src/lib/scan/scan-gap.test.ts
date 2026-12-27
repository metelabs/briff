import { describe, expect, it } from "vitest";

import { scanGap } from "./scan-gap";

const now = new Date("2026-12-27T12:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const repo = { lastScannedAt: daysAgo(1), scanIssue: null, githubInstallation: null };

describe("scanGap", () => {
  it("is null while the last complete scan is recent, a weekly one included", () => {
    expect(scanGap(repo, now)).toBeNull();
    expect(scanGap({ ...repo, lastScannedAt: daysAgo(7.5) }, now)).toBeNull();
    expect(scanGap({ ...repo, githubInstallation: { suspendedAt: null } }, now)).toBeNull();
  });

  it("names the reason, the one the user can act on first", () => {
    expect(scanGap({ ...repo, lastScannedAt: daysAgo(9) }, now)).toMatch(/^last scan /);
    expect(scanGap({ ...repo, lastScannedAt: null }, now)).toBe("never scanned");
    expect(scanGap({ ...repo, scanIssue: "1 file could not be read" }, now)).toBe(
      "1 file could not be read"
    );
    expect(
      scanGap(
        { lastScannedAt: daysAgo(30), scanIssue: "x", githubInstallation: { suspendedAt: now } },
        now
      )
    ).toBe("the GitHub App is suspended");
  });
});
