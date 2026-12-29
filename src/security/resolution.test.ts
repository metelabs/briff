import { describe, expect, it } from "vitest";

import {
  planAlertResolution,
  stillAffected,
  type InstalledDependency,
  type ResolvableAlert,
} from "./resolution";

// lodash < 4.17.21 is affected.
const RANGES = [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }];

const alert = (over: Partial<ResolvableAlert> = {}): ResolvableAlert => ({
  id: "a1",
  resolvedAt: null,
  packageId: "p-lodash",
  ecosystem: "npm",
  packageName: "lodash",
  affected: RANGES,
  covered: [{ ecosystem: "npm", name: "lodash" }],
  ...over,
});
const dep = (over: Partial<InstalledDependency> = {}): InstalledDependency => ({
  packageId: "p-lodash",
  ecosystem: "npm",
  name: "lodash",
  version: "4.17.20",
  unresolved: false,
  constraint: false,
  ...over,
});
const other = dep({ packageId: "p-other", name: "other", version: "1.0.0" });
const before = new Set(["p-lodash"]);

describe("stillAffected", () => {
  it("is true while an installed version is in the range", () => {
    expect(stillAffected(alert(), [dep()])).toBe(true);
    expect(stillAffected(alert(), [dep({ version: "4.17.21" })])).toBe(false);
  });

  it("keeps versions it cannot place affected", () => {
    expect(stillAffected(alert(), [dep({ version: "^4.17.0", unresolved: true })])).toBe(true);
    expect(stillAffected(alert(), [dep({ version: "v4", constraint: true })])).toBe(true);
    expect(stillAffected(alert({ affected: [] }), [dep({ version: "4.17.21" })])).toBe(true);
  });

  it("is false when the package is gone", () => {
    expect(stillAffected(alert(), [other])).toBe(false);
  });
});

describe("planAlertResolution", () => {
  it("resolves an open alert when the upload has the fixed version or no longer the package", () => {
    expect(planAlertResolution([alert()], before, true, [dep({ version: "4.17.21" })])).toEqual({
      resolve: ["a1"],
      reopen: [],
    });
    expect(planAlertResolution([alert()], before, true, [other])).toEqual({
      resolve: ["a1"],
      reopen: [],
    });
  });

  it("resolves a removed package only from a complete snapshot (a lockfile can fail to parse)", () => {
    expect(planAlertResolution([alert()], before, false, [other]).resolve).toEqual([]);
    expect(
      planAlertResolution([alert()], before, false, [other, dep({ version: "4.17.21" })]).resolve
    ).toEqual(["a1"]);
  });

  it("keeps an alert open while any installed version is affected", () => {
    const installed = [dep({ version: "4.17.21" }), dep({ version: "4.17.15" })];
    expect(planAlertResolution([alert()], before, true, installed)).toEqual({
      resolve: [],
      reopen: [],
    });
  });

  it("does not resolve from an upload without the package's ecosystem (a lockfile failed to parse)", () => {
    expect(planAlertResolution([alert()], before, true, [])).toEqual({ resolve: [], reopen: [] });
    const composerOnly = [dep({ packageId: "p-x", ecosystem: "Packagist", version: "1.0.0" })];
    expect(planAlertResolution([alert()], before, true, composerOnly)).toEqual({
      resolve: [],
      reopen: [],
    });
  });

  it("resolves a package that went in an earlier upload once a complete snapshot confirms it", () => {
    expect(planAlertResolution([alert()], new Set(), true, [other]).resolve).toEqual(["a1"]);
    expect(planAlertResolution([alert()], new Set(), false, [other]).resolve).toEqual([]);
    const fixed = dep({ version: "4.17.21" });
    expect(planAlertResolution([alert()], new Set(), false, [fixed]).resolve).toEqual([]);
  });

  it("never resolves an advisory whose OSV record covers several packages", () => {
    // The stored ranges may be another covered package's (security-scan projects the record
    // onto the package it was found for).
    const covered = [
      { ecosystem: "npm", name: "lodash" },
      { ecosystem: "npm", name: "lodash-driver" },
    ];
    const driver = dep({ packageId: "p-driver", name: "lodash-driver", version: "1.0.0" });
    const fixed = dep({ version: "4.17.21" });
    expect(
      planAlertResolution([alert({ covered })], before, true, [fixed, driver]).resolve
    ).toEqual([]);
    expect(planAlertResolution([alert({ covered })], before, true, [fixed]).resolve).toEqual([]);
    const own = [{ ecosystem: "npm", name: "lodash" }];
    expect(planAlertResolution([alert({ covered: own })], before, true, [fixed]).resolve).toEqual([
      "a1",
    ]);
  });

  it("resolves an advisory of several packages once a complete snapshot has none of them", () => {
    const covered = [
      { ecosystem: "npm", name: "lodash" },
      { ecosystem: "npm", name: "lodash-driver" },
    ];
    const driver = dep({ packageId: "p-driver", name: "lodash-driver", version: "1.0.0" });
    const plan = (complete: boolean, installed: InstalledDependency[]) =>
      planAlertResolution([alert({ covered })], before, complete, installed).resolve;
    expect(plan(true, [other])).toEqual(["a1"]);
    expect(plan(true, [other, driver])).toEqual([]);
    expect(plan(false, [other])).toEqual([]);
  });

  it("does not resolve while the advisory's packages are not known yet", () => {
    const fixed = [dep({ version: "4.17.21" })];
    expect(planAlertResolution([alert({ covered: null })], before, true, fixed).resolve).toEqual(
      []
    );
    expect(planAlertResolution([alert({ covered: null })], before, true, [other]).resolve).toEqual(
      []
    );
  });

  it("reopens a resolved alert when an affected version comes back, and leaves it otherwise", () => {
    const resolved = alert({ resolvedAt: new Date("2026-10-30T10:00:00Z") });
    expect(planAlertResolution([resolved], new Set(), true, [dep()])).toEqual({
      resolve: [],
      reopen: ["a1"],
    });
    expect(planAlertResolution([resolved], before, true, [dep({ version: "4.17.21" })])).toEqual({
      resolve: [],
      reopen: [],
    });
  });
});

describe("planAlertResolution on a manual stack", () => {
  const pypi = dep({ packageId: "p-django", ecosystem: "PyPI", name: "django", version: "5.0.0" });

  it("resolves a removed package even when no package of its ecosystem is left", () => {
    // A complete scan without any npm row could be a lockfile that failed to parse: kept open.
    expect(planAlertResolution([alert()], before, true, [pypi]).resolve).toEqual([]);
    // The user's own list says it is gone.
    expect(planAlertResolution([alert()], before, true, [pypi], true).resolve).toEqual(["a1"]);
  });
});
