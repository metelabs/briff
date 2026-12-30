import { describe, expect, it } from "vitest";

import type { Lock } from "./lock";
import { directInstalls, newestOnLine, parseReleases, routineUpdates } from "./routine";

const BEFORE = new Date("2026-06-01T00:00:00Z");
const releases = (versions: Record<string, string>, latest: string | null = null) => ({
  versions: Object.keys(versions),
  time: versions,
  latest,
});

describe("newestOnLine", () => {
  const known = releases({
    "1.2.0": "2026-01-01",
    "1.3.0": "2026-02-01",
    "1.10.0": "2026-03-01",
    "1.11.0-beta.1": "2026-03-02",
    "1.11.0": "2026-05-31T23:00:00Z",
    "1.12.0": "2026-06-02",
    "2.0.0": "2026-04-01",
  });

  it("takes the newest release of the line that is old enough", () => {
    expect(newestOnLine("1.2.0", known, BEFORE)).toBe("1.11.0");
    expect(newestOnLine("1.11.0", known, BEFORE)).toBeNull();
    expect(newestOnLine("2.0.0", known, BEFORE)).toBeNull();
  });

  it("stops at the version npm install would give, on its line only", () => {
    expect(newestOnLine("1.2.0", { ...known, latest: "1.3.0" }, BEFORE)).toBe("1.3.0");
    expect(newestOnLine("1.2.0", { ...known, latest: "2.0.0" }, BEFORE)).toBe("1.11.0");
  });

  it("treats 0.x minors as lines, and a version without a date as too new", () => {
    const zero = releases({ "0.4.2": "2026-01-01", "0.5.0": "2026-01-02", "0.4.3": "" });
    expect(newestOnLine("0.4.1", zero, BEFORE)).toBe("0.4.2");
  });
});

it("parseReleases reads npm's answer, and refuses one without dates", () => {
  const time = { "1.0.0": "2026-01-01" };
  expect(parseReleases({ versions: "1.0.0", time, "dist-tags": { latest: "1.0.0" } })).toEqual({
    versions: ["1.0.0"],
    time,
    latest: "1.0.0",
  });
  expect(parseReleases({ versions: ["1.0.0"] })).toBeNull();
  expect(parseReleases("1.0.0")).toBeNull();
});

describe("routineUpdates", () => {
  const lock: Lock = {
    packages: {
      "": {
        dependencies: { a: "^1.0.0", capped: ">=1.0.0 <1.1.0", git: "github:x/git", ui: "*" },
        devDependencies: { alias: "npm:real@~1.0.0", pinned: "1.0.0" },
      },
      "packages/ui": { version: "1.0.0" },
      "node_modules/ui": { link: true },
      "node_modules/a": { version: "1.0.0", dependencies: { deep: "^1.0.0" } },
      "node_modules/alias": { name: "real", version: "1.0.0" },
      "node_modules/capped": { version: "1.0.0" },
      "node_modules/deep": { version: "1.0.0" },
      "node_modules/git": { version: "1.0.0" },
      "node_modules/pinned": { version: "1.0.0" },
    },
  };
  const none = { fixes: [], manual: [] };
  const newer = async () => releases({ "1.0.0": "2026-01-01", "1.2.0": "2026-02-01" });

  it("covers what the project's own package.json files name, by their real names", () => {
    expect(directInstalls(lock).map((c) => c.package)).toEqual(["a", "capped", "real", "pinned"]);
  });

  it("goes as far as a range that keeps a package back allows", async () => {
    const more = async () =>
      releases({ "1.0.0": "2026-01-01", "1.0.7": "2026-01-02", "1.2.0": "2026-02-01" });
    const { updates } = await routineUpdates(lock, none, more, BEFORE);
    expect(updates.find((u) => u.package === "capped")?.target).toBe("1.0.7");
  });

  it("respects a range that keeps a package back", async () => {
    const { updates } = await routineUpdates(lock, none, newer, BEFORE);
    expect(updates.map((u) => [u.package, u.target])).toEqual([
      ["a", "1.2.0"],
      ["pinned", "1.2.0"],
      ["real", "1.2.0"],
    ]);
  });

  it("leaves a package with an open advisory to the security updates", async () => {
    const at = { package: "a", installed: "1.0.0", advisories: [] };
    const plan = { fixes: [], manual: [{ ...at, reason: "no_fix" as const }] };
    const { updates } = await routineUpdates(lock, plan, newer, BEFORE);
    expect(updates.map((u) => u.package)).toEqual(["pinned", "real"]);
  });

  it("names the packages the registry said nothing about", async () => {
    const some = async (name: string) => (name === "a" ? null : newer());
    const { updates, unknown } = await routineUpdates(lock, none, some, BEFORE);
    expect(unknown).toEqual(["a"]);
    const fails = (message: string) => async () => Promise.reject(new Error(message));
    expect((await routineUpdates(lock, none, fails("code E404"), BEFORE)).outage).toBe(false);
    expect((await routineUpdates(lock, none, fails("ETIMEDOUT"), BEFORE)).outage).toBe(true);
    expect(updates.map((u) => u.package)).toEqual(["pinned", "real"]);
  });
});
