import { describe, expect, it } from "vitest";

import { GitHub } from "./github";
import type { FixPlan } from "./plan";
import type { Kind } from "./report";
import { run, type Workspace } from "./run";

const BRANCH = "briff/security-updates";

const PLAN: FixPlan = {
  version: 1,
  repo: "acme/shop",
  watched: true,
  fixes: [
    {
      package: "@acme/left",
      installed: "2.0.0",
      target: "2.1.0",
      advisories: [{ id: "GHSA-1", severity: "HIGH", exploited: true }],
    },
  ],
  manual: [],
  otherPackages: 0,
};
const NONE: FixPlan = { ...PLAN, fixes: [] };

const lockWith = (version: string) =>
  JSON.stringify({
    packages: {
      "": { dependencies: { "@acme/left": "^2.0.0" } },
      "node_modules/@acme/left": { version },
    },
  });

function workspace(updated = "2.1.0", extra: Record<string, string> = {}): Workspace {
  const files = new Map(
    Object.entries({
      "package.json": '{"dependencies":{"@acme/left":"^2.0.0"}}',
      "package-lock.json": lockWith("2.0.0"),
      ...extra,
    })
  );
  return {
    head: "base",
    files: [...files.keys()],
    read: (path) => files.get(path) ?? "",
    write: (path, text) => void files.set(path, text),
    npmUpdate: async () => {
      if (updated === "fails") throw new Error("registry down");
      files.set("package-lock.json", lockWith(updated));
    },
    releases: async () => ({
      versions: ["2.0.0", "2.1.0"],
      time: { "2.0.0": "2025-01-01", "2.1.0": "2025-02-01" },
      latest: "2.1.0",
    }),
  };
}

interface FakePull {
  number: number;
  html_url: string;
  title: string;
  head: string;
  state: string;
  body: string;
  merged_at: string | null;
}

const NONE_SHA = "0".repeat(40);

/** GitHub's side in memory; `writes` lists every call that changed something. */
function fakeGitHub() {
  const refs = new Map<string, string>();
  const commits = new Map<
    string,
    { message: string; tree: { sha: string }; parents: { sha: string }[] }
  >([["base", { message: "base", tree: { sha: "T0" }, parents: [] }]]);
  const trees = new Map<string, Map<string, string>>([["T0", new Map()]]);
  const pulls: FakePull[] = [];
  const writes: string[] = [];
  const hooks: { beforeMove?: () => void } = {};
  const blob = async (text: string) => {
    const bytes = new TextEncoder().encode(
      `blob ${new TextEncoder().encode(text).length}\0${text}`
    );
    return Buffer.from(await crypto.subtle.digest("SHA-1", bytes)).toString("hex");
  };
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/repos/acme/shop", "");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const json = (value: unknown, status = 200) => Response.json(value, { status });
    if (path === "/graphql") {
      const [{ name, beforeOid, afterOid }] = body.variables.input.refUpdates;
      const branch = name.slice("refs/heads/".length);
      if (hooks.beforeMove) hooks.beforeMove();
      if ((refs.get(branch) ?? NONE_SHA) !== beforeOid)
        return json({ errors: [{ message: "ref is not at the expected commit" }] });
      writes.push(`MOVE ${branch}`);
      if (afterOid === NONE_SHA) refs.delete(branch);
      else refs.set(branch, afterOid);
      return json({ data: {} });
    }
    if (method !== "GET") writes.push(`${method} ${path}`);
    if (path === "") return json({ node_id: "R1" });
    const tail = path.split("/").pop() ?? "";
    if (path.startsWith("/git/ref/heads/")) {
      const sha = refs.get(path.slice("/git/ref/heads/".length));
      return sha ? json({ object: { sha } }) : json({ message: "Not Found" }, 404);
    }
    if (path === "/git/trees") {
      const tree = new Map(trees.get(body.base_tree));
      for (const f of body.tree) tree.set(f.path, await blob(f.content));
      trees.set(`T${trees.size}`, tree);
      return json({ sha: `T${trees.size - 1}` });
    }
    if (path === "/git/commits") {
      const sha = `C${commits.size}`;
      commits.set(sha, {
        message: body.message,
        tree: { sha: body.tree },
        parents: body.parents.map((sha: string) => ({ sha })),
      });
      return json({ sha });
    }
    if (path.startsWith("/git/commits/")) return json(commits.get(tail));
    if (path.startsWith("/git/trees/"))
      return json({
        tree: [...(trees.get(tail) ?? [])].map(([p, sha]) => ({ path: p, type: "blob", sha })),
      });
    if (path === "/pulls" && method === "GET") {
      const size = Number(url.searchParams.get("per_page"));
      const from = (Number(url.searchParams.get("page")) - 1) * size;
      const { state, head } = Object.fromEntries(url.searchParams);
      const found = pulls.filter((p) => p.state === state && head === `acme:${p.head}`).reverse();
      return json(found.slice(from, from + size));
    }
    if (path === "/pulls") {
      const number = pulls.length + 1;
      pulls.push({
        number,
        html_url: `https://x/${number}`,
        state: "open",
        merged_at: null,
        ...body,
      });
      return json(pulls[number - 1], 201);
    }
    if (path.endsWith("/comments")) return json({}, 201);
    Object.assign(pulls[Number(tail) - 1], body);
    return json(pulls[Number(tail) - 1]);
  }) as typeof fetch;
  const api = new GitHub(
    "https://api.example.com",
    "https://api.example.com/graphql",
    "acme/shop",
    "t",
    fetcher,
    async () => {}
  );
  const go = (plan = PLAN, files = workspace(), kind: Kind = "security") => {
    writes.length = 0;
    return run(plan, files, api, {
      kind,
      base: "main",
      title: "fix(deps): x",
      dryRun: false,
    });
  };
  return { go, pulls, refs, commits, writes, hooks };
}

describe("run", () => {
  it("opens one pull request, and does not touch it again while nothing changed", async () => {
    const gh = fakeGitHub();
    expect((await gh.go()).message).toBe("Opened #1 with 1 update.");
    expect(gh.pulls[0].body).toContain("`@acme/left` | 2.0.0 | 2.1.0 |");
    expect(gh.pulls[0].body).toContain("**used in attacks**");
    // A bare scope would notify that team.
    expect(gh.pulls[0].body.replace(/`[^`]*`/g, "")).not.toContain("@acme");
    expect([...gh.commits.values()].some((c) => c.message.includes("@acme"))).toBe(false);

    expect((await gh.go()).message).toBe("#1 is up to date.");
    expect(gh.writes).toEqual([]);

    expect((await gh.go(PLAN, workspace("2.2.0"))).message).toBe("Updated #1.");
    expect(gh.pulls).toHaveLength(1);
  });

  it("leaves a branch with someone's commit alone", async () => {
    const gh = fakeGitHub();
    await gh.go();
    gh.commits.set("human", { message: "make the build pass", tree: { sha: "T1" }, parents: [] });
    gh.refs.set(BRANCH, "human");
    expect((await gh.go(NONE)).message).toContain("#1 has a commit that is not from briff-fix");
    expect(gh.writes).toEqual([]);
  });

  it("does not propose closed updates again, until there is another one", async () => {
    const gh = fakeGitHub();
    await gh.go();
    gh.pulls[0].state = "closed";
    expect((await gh.go()).message).toContain("not proposed again");
    expect(gh.writes).toEqual([]);
    // Also when a hundred later ones were merged.
    const merged = { ...gh.pulls[0], body: "", merged_at: "2026-01-01" };
    for (let n = 2; n <= 101; n++) gh.pulls.push({ ...merged, number: n });
    expect((await gh.go()).message).toContain("not proposed again");
    gh.pulls.length = 1;
    const newer = { ...PLAN, fixes: [{ ...PLAN.fixes[0], target: "2.1.1" }] };
    expect((await gh.go(newer, workspace("2.1.1"))).message).toBe("Opened #2 with 1 update.");
  });

  it("leaves a declined update out of the next pull request, and names it", async () => {
    const gh = fakeGitHub();
    await gh.go();
    gh.pulls[0].state = "closed";
    const other = { ...PLAN.fixes[0], package: "right", installed: "1.0.0", target: "1.0.1" };
    const lock = (right: string) =>
      JSON.stringify({
        packages: {
          "": { dependencies: { "@acme/left": "^2.0.0", right: "^1.0.0" } },
          "node_modules/@acme/left": { version: "2.0.0" },
          "node_modules/right": { version: right },
        },
      });
    const ws = workspace("", { "package-lock.json": lock("1.0.0") });
    const asked: string[] = [];
    ws.npmUpdate = async (_dir, names) => {
      asked.push(...names);
      ws.write("package-lock.json", lock("1.0.1"));
    };
    const res = await gh.go({ ...PLAN, fixes: [...PLAN.fixes, other] }, ws);
    expect(res.message).toBe("Opened #2 with 1 update.");
    expect(asked).toEqual(["right"]);
    expect(gh.pulls[1].body).toContain("its pull request was closed without merging");
  });

  it("rebuilds the branch when the default branch already has one of its files", async () => {
    const gh = fakeGitHub();
    const pinned = { "package.json": '{"dependencies":{"@acme/left":"2.0.0"}}' };
    const lock = (version: string) =>
      lockWith(version).replace('"^2.0.0"', version === "2.0.0" ? '"2.0.0"' : '"2.1.0"');
    const both = workspace("", { ...pinned, "package-lock.json": lock("2.0.0") });
    both.npmUpdate = async () => both.write("package-lock.json", lockWith("2.1.0"));
    await gh.go(PLAN, both);
    gh.commits.set("base2", { message: "raise it", tree: { sha: "T0" }, parents: [] });
    // Only the lockfile is left to change, and it ends up the same as before.
    const one = { ...workspace(), head: "base2" };
    expect((await gh.go(PLAN, one)).message).toBe("Updated #1.");
    expect(gh.commits.get(gh.refs.get(BRANCH) ?? "")?.parents).toEqual([{ sha: "base2" }]);
  });

  it("never overwrites a commit pushed while it was working", async () => {
    const gh = fakeGitHub();
    await gh.go();
    gh.hooks.beforeMove = () => void gh.refs.set(BRANCH, "human");
    await expect(gh.go(PLAN, workspace("2.2.0"))).rejects.toThrow("did not move the branch");
    expect(gh.refs.get(BRANCH)).toBe("human");
  });

  it("closes the pull request when nothing is left, and proposes a returning update", async () => {
    const gh = fakeGitHub();
    await gh.go();
    expect((await gh.go(NONE)).message).toBe("Closed #1: nothing is left to update.");
    expect(gh.pulls[0].state).toBe("closed");
    expect(gh.refs.has(BRANCH)).toBe(false);
    expect((await gh.go()).message).toBe("Opened #2 with 1 update.");
  });

  it("keeps the pull request when npm only failed this time", async () => {
    const gh = fakeGitHub();
    await gh.go();
    const res = await gh.go(PLAN, workspace("fails"));
    expect(res.details).toContain("registry down");
    expect(gh.writes).toEqual([]);
    expect(gh.pulls[0].state).toBe("open");
  });

  it("changes nothing for a repo Briff does not check, or one without npm", async () => {
    const gh = fakeGitHub();
    expect((await gh.go({ ...PLAN, watched: false })).message).toContain("add it to a stream");
    const none = { ...workspace(), files: ["yarn.lock", "test/fixtures/package-lock.json"] };
    expect((await gh.go(PLAN, none)).message).toContain("No package-lock.json");
    expect(gh.writes).toEqual([]);
  });

  it("lists what people have to do", async () => {
    const gh = fakeGitHub();
    const manual: FixPlan["manual"] = [
      { package: "@acme/left", installed: "2.0.0", reason: "malware", advisories: [] },
      { package: "not-here", installed: "1.0.0", reason: "no_fix", advisories: [] },
    ];
    const res = await gh.go({ ...NONE, manual });
    expect(res.details).toContain("**malicious release**");
    expect(res.details).not.toContain("not-here");
    expect(gh.writes).toEqual([]);
  });

  it("keeps routine updates in a pull request of their own", async () => {
    const gh = fakeGitHub();
    await gh.go();
    // The security update has it, so there is nothing routine about this package.
    expect((await gh.go(PLAN, workspace(), "routine")).message).toBe("Nothing to update.");
    expect((await gh.go(NONE, workspace(), "routine")).message).toBe("Opened #2 with 1 update.");
    expect([...gh.refs.keys()]).toEqual([BRANCH, "briff/routine-updates"]);
    expect(gh.pulls[1].body).toContain("| `@acme/left` | 2.0.0 | 2.1.0 |\n");
    expect(gh.pulls[1].body).not.toContain("have known vulnerabilities");
  });

  it("keeps the routine pull request when the registry does not answer", async () => {
    const gh = fakeGitHub();
    await gh.go(NONE, workspace(), "routine");
    const silent = { ...workspace(), releases: async () => Promise.reject(new Error("down")) };
    const res = await gh.go(NONE, silent, "routine");
    expect(res.message).toContain("did not answer for every package");
    expect(res.details).toContain("`@acme/left`");
    expect(gh.writes).toEqual([]);
  });
});
