import { describe, expect, it } from "vitest";

import { parsePlan } from "@fix/plan";

import { fixPlan, type FixPlanRow } from "./plan";

const row = (
  name: string,
  installedVersions: string[],
  events: [introduced: string, fixed: string | null][],
  over: Partial<FixPlanRow["advisory"]> & {
    ecosystem?: string;
    kind?: string;
    reviewed?: boolean;
  } = {}
): FixPlanRow => ({
  kind: over.kind ?? "new",
  reviewedAt: over.reviewed ? new Date() : null,
  installedVersions,
  advisory: {
    osvId: over.osvId ?? "GHSA-1",
    severity: over.severity ?? "HIGH",
    aliases: over.aliases ?? [],
    exploitedAt: over.exploitedAt ?? null,
    affected: events.map(([introduced, fixed]) => ({
      type: "SEMVER",
      events: [{ introduced }, ...(fixed ? [{ fixed }] : [])],
    })),
    package: { name, ecosystem: over.ecosystem ?? "npm" },
  },
});

const plan = (...rows: FixPlanRow[]) => {
  const built = fixPlan("acme/shop", true, rows);
  // Whatever Briff sends, its own action accepts.
  expect(parsePlan(JSON.parse(JSON.stringify(built)))).toEqual(built);
  return built;
};

describe("fixPlan", () => {
  it("names the highest fix on each installed line, for all advisories of a version at once", () => {
    const { fixes } = plan(
      row(
        "next",
        ["15.2.3", "16.0.0"],
        [
          ["15.0.0", "15.2.9"],
          ["16.0.0", "16.0.4"],
        ]
      ),
      row("next", ["15.2.3", "16.0.0"], [["15.0.0", "15.3.1"]], { osvId: "GHSA-2" })
    );
    expect(fixes.map((f) => [f.installed, f.target, f.advisories.map((a) => a.id)])).toEqual([
      ["15.2.3", "15.3.1", ["GHSA-1", "GHSA-2"]],
      ["16.0.0", "16.0.4", ["GHSA-1"]],
    ]);
  });

  it("leaves a version without a fix on its line, and a malicious release, to people", () => {
    const { fixes, manual } = plan(
      row("vite", ["4.5.5"], [["0", "6.4.6"]]),
      row("evil", ["1.0.0"], [["0", "1.0.1"]], { osvId: "MAL-2026-1" })
    );
    expect(fixes).toEqual([]);
    expect(manual.map((m) => [m.package, m.reason])).toEqual([
      ["evil", "malware"],
      ["vite", "no_fix"],
    ]);
  });

  it("splits a version's advisories into those its line fixes and those it does not", () => {
    const { fixes, manual } = plan(
      row("minimatch", ["10.1.1"], [["10.0.0", "10.2.3"]]),
      row("minimatch", ["10.1.1"], [["7.4.0", "11.0.8"]], { osvId: "GHSA-2" })
    );
    expect(fixes.map((f) => [f.target, f.advisories.map((a) => a.id)])).toEqual([
      ["10.2.3", ["GHSA-1"]],
    ]);
    expect(manual.map((m) => [m.reason, m.advisories.map((a) => a.id)])).toEqual([
      ["no_fix", ["GHSA-2"]],
    ]);
  });

  it("names a version none of the advisories affects, also when one came back later", () => {
    const again: [string, string | null][] = [
      ["1.0.0", "1.2.0"],
      ["1.3.0", "1.4.0"],
    ];
    const other = row("left", ["1.0.0"], [["0", "1.3.1"]], { osvId: "GHSA-2" });
    expect(plan(row("left", ["1.0.0"], again), other).fixes[0].target).toBe("1.4.0");

    const never = plan(row("left", ["1.0.0"], [again[0], ["1.3.0", null]]), other);
    expect(never.fixes).toEqual([]);
    expect(never.manual[0].advisories).toHaveLength(2);
  });

  it("puts what is used in attacks first and leaves reviewed backlog and other ecosystems out", () => {
    const { fixes, otherPackages } = plan(
      row("a", ["1.0.0"], [["0", "1.0.1"]], { severity: "CRITICAL" }),
      row("b", ["1.0.0"], [["0", "1.0.1"]], { severity: "LOW", exploitedAt: new Date() }),
      row("c", ["1.0.0"], [["0", "1.0.1"]], { kind: "backlog", reviewed: true }),
      row("d", ["1.0.0"], [["0", "1.0.1"]], { ecosystem: "PyPI" }),
      row("d", ["1.0.0"], [["0", "1.0.1"]], { ecosystem: "PyPI", osvId: "GHSA-2" })
    );
    expect(fixes.map((f) => f.package)).toEqual(["b", "a"]);
    expect(otherPackages).toBe(1);
  });
});
