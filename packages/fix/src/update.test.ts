import { describe, expect, it } from "vitest";

import {
  accepts,
  dependentsOf,
  parseLock,
  peerConflicts,
  resolveFrom,
  type LockEntry,
} from "./lock";
import { raisedSpec, replaceSpec } from "./manifest";
import type { PlannedFix } from "./plan";
import { applyFixes, type Project } from "./update";

const fix = (name: string, installed: string, target: string): PlannedFix => ({
  package: name,
  installed,
  target,
  advisories: [{ id: "GHSA-1", severity: "HIGH", exploited: false }],
});

/** A project in memory; `npm` stands in for `npm update` and changes the lockfile's packages. */
function project(
  packages: Record<string, LockEntry>,
  npm: (packages: Record<string, LockEntry>, names: readonly string[]) => void
) {
  const files = new Map<string, string>();
  for (const [path, entry] of Object.entries(packages)) {
    if (!path.includes("node_modules/"))
      files.set(path ? `${path}/package.json` : "package.json", JSON.stringify(entry, null, 2));
  }
  files.set("package-lock.json", JSON.stringify({ lockfileVersion: 3, packages }));
  const calls: string[][] = [];
  const it: Project = {
    read: (path) => files.get(path) ?? "",
    write: (path, text) => void files.set(path, text),
    npmUpdate: async (names) => {
      calls.push([...names].sort());
      const lock = JSON.parse(files.get("package-lock.json") ?? "") as {
        packages: Record<string, LockEntry>;
      };
      npm(lock.packages, names);
      files.set("package-lock.json", JSON.stringify(lock));
    },
  };
  return { project: it, files, calls };
}

describe("applyFixes", () => {
  it("lets npm move a package its parents accept, and leaves package.json alone", async () => {
    const {
      project: p,
      files,
      calls,
    } = project(
      {
        "": { dependencies: { a: "^1.0.0" } },
        "node_modules/a": { version: "1.0.0", dependencies: { left: "^2.0.0" } },
        "node_modules/left": { version: "2.0.0" },
      },
      (packages) => void (packages["node_modules/left"].version = "2.3.0")
    );
    const manifest = files.get("package.json");
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0"), fix("gone", "1.0.0", "1.0.1")]);
    expect(res.applied.map((a) => [a.fix.package, a.to])).toEqual([["left", ["2.3.0"]]]);
    expect(res.skipped).toEqual([]);
    expect(calls).toEqual([["left"]]);
    expect(files.get("package.json")).toBe(manifest);
  });

  it("raises a pinned requirement in the workspace that has it, keeping its form", async () => {
    const { project: p, files } = project(
      {
        "": { dependencies: {} },
        "apps/web": { devDependencies: { left: "~2.0.0" } },
        "node_modules/left": { version: "2.0.0" },
      },
      (packages) => void (packages["node_modules/left"].version = "2.1.0")
    );
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.applied).toHaveLength(1);
    expect(files.get("apps/web/package.json")).toContain('"left": "~2.1.0"');
  });

  it("moves a parent that pins the old version, then the parent's own parent", async () => {
    const { project: p, calls } = project(
      {
        "": { dependencies: { top: "^1.0.0" } },
        "node_modules/top": { version: "1.0.0", dependencies: { mid: "1.0.0" } },
        "node_modules/mid": { version: "1.0.0", dependencies: { left: "2.0.0" } },
        "node_modules/left": { version: "2.0.0" },
      },
      (packages, names) => {
        // `mid` is pinned too: nothing moves before `top` does.
        if (!names.includes("top")) return;
        packages["node_modules/top"] = { version: "1.1.0", dependencies: { mid: "1.1.0" } };
        packages["node_modules/mid"] = { version: "1.1.0", dependencies: { left: "2.1.0" } };
        packages["node_modules/left"] = { version: "2.1.0" };
      }
    );
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(calls).toEqual([
      ["left", "mid"],
      ["left", "mid", "top"],
    ]);
    expect(res.applied).toHaveLength(1);
    expect(res.moved.map((m) => [m.name, m.from, m.to])).toEqual([
      ["mid", ["1.0.0"], ["1.1.0"]],
      ["top", ["1.0.0"], ["1.1.0"]],
    ]);
  });

  it("names the parent that holds the old version back, and undoes what it tried", async () => {
    const { project: p, files } = project(
      {
        "": { dependencies: { a: "^1.0.0" } },
        "node_modules/a": { version: "1.0.0", dependencies: { left: "2.0.0" } },
        "node_modules/left": { version: "2.0.0" },
      },
      (packages) => void (packages["node_modules/a"].version = "1.0.9")
    );
    const before = files.get("package-lock.json");
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.applied).toEqual([]);
    expect(res.skipped[0].reason).toEqual({ kind: "held", by: ["a@1.0.9"] });
    expect(files.get("package-lock.json")).toBe(before);
  });

  it("refuses a new major version, also when a wide requirement allows it", async () => {
    const { project: p, files } = project(
      { "": { dependencies: { left: ">=2" } }, "node_modules/left": { version: "2.0.0" } },
      (packages) => void (packages["node_modules/left"].version = "3.0.0")
    );
    const before = files.get("package-lock.json");
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.skipped[0].reason).toEqual({ kind: "major", name: "left" });
    expect(files.get("package-lock.json")).toBe(before);
  });

  const nested = (): Record<string, LockEntry> => ({
    "": { dependencies: { a: "^1.0.0", b: "^1.0.0" } },
    "node_modules/a": { version: "1.0.0", dependencies: { left: ">=1" } },
    "node_modules/a/node_modules/left": { version: "1.0.0" },
    "node_modules/b": { version: "1.0.0", dependencies: { left: "*" } },
    "node_modules/left": { version: "2.0.0" },
  });

  it("refuses to hand a package the other major version that is installed already", async () => {
    const { project: p } = project(
      nested(),
      (packages) => void delete packages["node_modules/a/node_modules/left"]
    );
    const res = await applyFixes(p, [fix("left", "1.0.0", "1.1.0")]);
    expect(res.applied).toEqual([]);
    expect(res.skipped[0].reason).toEqual({ kind: "major", name: "left" });
  });

  it("lets an updated package ask for the other major version itself", async () => {
    const { project: p } = project(nested(), (packages) => {
      delete packages["node_modules/a/node_modules/left"];
      packages["node_modules/a"] = { version: "1.1.0", dependencies: { left: "^2.0.0" } };
    });
    const res = await applyFixes(p, [fix("left", "1.0.0", "1.1.0")]);
    expect(res.applied).toHaveLength(1);
  });

  it("does not take an older copy that was there already for the fix", async () => {
    const packages = nested();
    packages["node_modules/left"].version = "1.0.5";
    const { project: p } = project(
      packages,
      (lock) => void delete lock["node_modules/a/node_modules/left"]
    );
    const res = await applyFixes(p, [fix("left", "1.0.0", "1.1.0")]);
    expect(res.applied).toEqual([]);
    expect(res.skipped).toHaveLength(1);
  });

  it("follows each alias of a package on its own", async () => {
    const { project: p } = project(
      {
        "": { dependencies: { a: "^1.0.0" } },
        "node_modules/a": {
          version: "1.0.0",
          dependencies: { first: "npm:left@>=1", second: "npm:left@1.0.5" },
        },
        "node_modules/first": { name: "left", version: "1.0.0" },
        "node_modules/second": { name: "left", version: "1.0.5" },
      },
      (packages) => void (packages["node_modules/first"].version = "1.0.5")
    );
    const res = await applyFixes(p, [fix("left", "1.0.0", "1.1.0")]);
    expect(res.applied).toEqual([]);
    expect(res.skipped).toHaveLength(1);
  });

  it("refuses a new major version of another package the project asks for", async () => {
    const { project: p } = project(
      {
        "": { dependencies: { left: "^2.0.0", other: ">=1" } },
        "node_modules/left": { version: "2.0.0" },
        "node_modules/other": { version: "1.0.0" },
      },
      (packages) => {
        packages["node_modules/left"].version = "2.1.0";
        packages["node_modules/other"].version = "2.0.0";
      }
    );
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.skipped[0].reason).toEqual({ kind: "major", name: "other" });
  });

  it("moves a package whose peer requirement pins the old version", async () => {
    const { project: p, calls } = project(
      {
        "": { dependencies: { left: "^2.0.0", plugin: "^2.0.0" } },
        "node_modules/left": { version: "2.0.0" },
        "node_modules/plugin": { version: "2.0.0", peerDependencies: { left: "2.0.0" } },
      },
      (packages, names) => {
        if (!names.includes("plugin")) return;
        packages["node_modules/left"].version = "2.1.0";
        packages["node_modules/plugin"] = { version: "2.1.0", peerDependencies: { left: "2.1.0" } };
      }
    );
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.applied).toHaveLength(1);
    expect(calls).toEqual([["left", "plugin"]]);
  });

  it("does not split a family: a new version whose peer is not there is undone", async () => {
    const { project: p, files } = project(
      {
        "": { dependencies: { core: "3.0.0", ui: "^3.0.0" } },
        "node_modules/core": { version: "3.0.0" },
        "node_modules/ui": { version: "3.0.0", peerDependencies: { core: "3.0.0" } },
      },
      (packages) =>
        void (packages["node_modules/ui"] = {
          version: "3.1.0",
          peerDependencies: { core: "3.1.0" },
        })
    );
    const before = files.get("package-lock.json");
    const res = await applyFixes(p, [fix("ui", "3.0.0", "3.1.0")]);
    expect(res.skipped[0].reason).toEqual({
      kind: "peer",
      name: "ui",
      peer: "core",
      spec: "3.1.0",
    });
    expect(files.get("package-lock.json")).toBe(before);
  });

  it("does not count a newer version that is still older than the fix", async () => {
    const { project: p } = project(
      { "": { dependencies: { left: "^2.0.0" } }, "node_modules/left": { version: "2.0.0" } },
      (packages) => void (packages["node_modules/left"].version = "2.0.5")
    );
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.applied).toEqual([]);
    expect(res.skipped[0].reason.kind).toBe("held");
  });

  it("keeps the other packages' updates when npm fails on one, and stops when time is up", async () => {
    const packages = {
      "": { dependencies: { bad: "^1.0.0", left: "^2.0.0", late: "^1.0.0" } },
      "node_modules/bad": { version: "1.0.0" },
      "node_modules/left": { version: "2.0.0" },
      "node_modules/late": { version: "1.0.0" },
    };
    const { project: p } = project(packages, (lock, names) => {
      if (names.includes("bad")) throw new Error("ERESOLVE");
      lock["node_modules/left"].version = "2.1.0";
    });
    let asked = 0;
    const res = await applyFixes(
      p,
      [fix("bad", "1.0.0", "1.0.1"), fix("left", "2.0.0", "2.1.0"), fix("late", "1.0.0", "1.0.1")],
      () => ++asked <= 2
    );
    expect(res.applied.map((a) => a.fix.package)).toEqual(["left"]);
    expect(res.skipped.map((s) => s.reason)).toEqual([
      { kind: "npm", message: "ERESOLVE" },
      { kind: "time" },
    ]);
  });

  it("leaves a requirement without a version to people", async () => {
    const { project: p } = project(
      {
        "": { dependencies: { left: "github:acme/left" } },
        "node_modules/left": { version: "2.0.0" },
      },
      () => {}
    );
    const res = await applyFixes(p, [fix("left", "2.0.0", "2.1.0")]);
    expect(res.skipped[0].reason).toEqual({ kind: "manifest", spec: "github:acme/left" });
  });
});

it("lets an optional peer be: the package works without it", () => {
  const helper: LockEntry = { version: "1.0.0", peerDependencies: { left: "^3.0.0" } };
  const lock = (entry: LockEntry) => ({
    packages: { "node_modules/helper": entry, "node_modules/left": { version: "2.0.0" } },
  });
  expect(peerConflicts(lock(helper))).toEqual([
    { path: "node_modules/helper", name: "helper", peer: "left", spec: "^3.0.0" },
  ]);
  expect(peerConflicts({ packages: { "node_modules/helper": helper } })).toHaveLength(1);
  expect(
    peerConflicts(lock({ ...helper, peerDependenciesMeta: { left: { optional: true } } }))
  ).toEqual([]);
});

describe("the lockfile", () => {
  const lock = {
    packages: {
      "": { dependencies: { a: "^1.0.0" } },
      "apps/web": { devDependencies: { left: "^2.0.0" } },
      "apps/web/node_modules/left": { version: "2.0.0" },
      "node_modules/a": { version: "1.0.0", dependencies: { left: "^1.0.0" } },
      "node_modules/a/node_modules/left": { version: "1.0.0" },
      "node_modules/left": { version: "3.0.0" },
    } as Record<string, LockEntry>,
  };

  it("finds each package's own copy", () => {
    expect(resolveFrom(lock, "node_modules/a", "left")).toBe("node_modules/a/node_modules/left");
    expect(resolveFrom(lock, "apps/web", "left")).toBe("apps/web/node_modules/left");
    expect(resolveFrom(lock, "", "left")).toBe("node_modules/left");
    expect(dependentsOf(lock, "apps/web/node_modules/left").map((d) => d.path)).toEqual([
      "apps/web",
    ]);
    expect(dependentsOf(lock, "node_modules/left")).toEqual([]);
  });

  it("reads requirements, aliases included", () => {
    expect(accepts("^2.0.0", "2.1.0")).toBe(true);
    expect(accepts("npm:left@~2.0.0", "2.1.0")).toBe(false);
    expect(accepts("npm:@acme/left@^2.0.0", "2.1.0")).toBe(true);
    expect(accepts("github:acme/left", "2.1.0")).toBe(false);
    expect(parseLock('{"lockfileVersion":1,"dependencies":{}}')).toBeNull();
  });
});

describe("package.json", () => {
  it("raises exact, caret, tilde and alias requirements only", () => {
    expect(
      ["1.0.0", "^1.0.0", "~1.0.0", "=1.0.0", "npm:@x/y@^1.0.0"].map((s) => raisedSpec(s, "1.2.0"))
    ).toEqual(["1.2.0", "^1.2.0", "~1.2.0", "=1.2.0", "npm:@x/y@^1.2.0"]);
    expect(
      [">=1 <1.2", "1.x", "latest", "file:../y", "^1.0.0 || ^2.0.0"].map((s) =>
        raisedSpec(s, "1.2.0")
      )
    ).toEqual([null, null, null, null, null]);
  });

  it("changes one line of one section and keeps the rest byte for byte", () => {
    const text =
      '{\n\t"overrides": { "a.b": "1.0.0" },\n\t"dependencies": {\n\t\t"a.b": "1.0.0",\n\t\t"axb": "1.0.0"\n\t},\n\t"devDependencies": { "a.b": "1.0.0" }\n}\n';
    expect(replaceSpec(text, "dependencies", "a.b", "1.0.0", "1.0.1")).toBe(
      text.replace('\t\t"a.b": "1.0.0"', '\t\t"a.b": "1.0.1"')
    );
    expect(replaceSpec(text, "optionalDependencies", "a.b", "1.0.0", "1.0.1")).toBeNull();
  });
});

describe("applyFixes with everything at once", () => {
  /** `core` and `dom` only work at the same version; `bad` always fails. */
  const family = () =>
    project(
      {
        "": { dependencies: { bad: "^1.0.0", core: "^1.0.0", dom: "^1.0.0", zed: "^1.0.0" } },
        "node_modules/bad": { version: "1.0.0" },
        "node_modules/core": { version: "1.0.0" },
        "node_modules/dom": { version: "1.0.0", peerDependencies: { core: "1.0.0" } },
        "node_modules/zed": { version: "1.0.0" },
      },
      (packages, names) => {
        if (names.includes("bad")) throw new Error("no such release");
        for (const name of names) packages[`node_modules/${name}`].version = "1.1.0";
        if (names.includes("dom"))
          packages["node_modules/dom"].peerDependencies = { core: "1.1.0" };
      }
    );
  const all = ["bad", "core", "dom", "zed"].map((n) => fix(n, "1.0.0", "1.1.0"));

  it("needs one npm run when nothing fails", async () => {
    const { project: p, calls } = family();
    const res = await applyFixes(p, all.slice(1), undefined, true);
    expect(res.applied.map((a) => a.fix.package)).toEqual(["core", "dom", "zed"]);
    expect(calls).toHaveLength(1);
  });

  it("leaves out only what fails, and tries packages that need each other together", async () => {
    // Split into [bad, core] and [dom, zed]: neither half can work alone.
    const { project: p } = family();
    const res = await applyFixes(p, all, undefined, true);
    expect(res.applied.map((a) => a.fix.package)).toEqual(["core", "dom", "zed"]);
    expect(res.skipped.map((s) => s.fix.package)).toEqual(["bad"]);
  });

  it("brings them together again when no part worked at first", async () => {
    const { project: p } = family();
    const res = await applyFixes(p, all.slice(0, 3), undefined, true);
    expect(res.applied.map((a) => a.fix.package)).toEqual(["core", "dom"]);
    expect(res.skipped.map((s) => s.fix.package)).toEqual(["bad"]);
  });
});
