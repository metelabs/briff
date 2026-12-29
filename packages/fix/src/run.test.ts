import { describe, expect, it } from "vitest";

import { GitHub } from "./github";
import type { FixPlan } from "./plan";
import { BRANCH, run, type Workspace } from "./run";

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
  };
}

interface FakePull {
  number: number;
  html_url: string;
  title: string;
  state: string;
  body: string;
  merged_at: string | null;
}

/** GitHub's side in memory; `writes` lists every call that changed something. */
function fakeGitHub() {
  const refs = new Map<string, string>();
  const commits = new Map<string, { message: string; tree: { sha: string } }>([
    ["base", { message: "base", tree: { sha: "T0" } }],
  ]);
  const trees = new Map<string, Map<string, string>>([["T0", new Map()]]);
  const pulls: FakePull[] = [];
  const writes: string[] = [];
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
    if (method !== "GET") writes.push(`${method} ${path}`);
    const json = (value: unknown, status = 200) => Response.json(value, { status });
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
      commits.set(sha, { message: body.message, tree: { sha: body.tree } });
      return json({ sha });
    }
    if (path.startsWith("/git/commits/")) return json(commits.get(tail));
    if (path.startsWith("/git/trees/"))
      return json({ tree: [...(trees.get(tail) ?? [])].map(([p, sha]) => ({ path: p, sha })) });
    if (path === "/git/refs") {
      refs.set(body.ref.slice("refs/heads/".length), body.sha);
      return json({}, 201);
    }
    if (path.startsWith("/git/refs/heads/")) {
      const name = path.slice("/git/refs/heads/".length);
      if (method === "DELETE") {
        refs.delete(name);
        return new Response(null, { status: 204 });
      }
      refs.set(name, body.sha);
      return json({});
    }
    if (path === "/pulls" && method === "GET")
      return json(pulls.filter((p) => p.state === url.searchParams.get("state")));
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
  const api = new GitHub("https://api.example.com", "acme/shop", "t", fetcher, async () => {});
  const go = (plan = PLAN, files = workspace()) => {
    writes.length = 0;
    return run(plan, files, api, { base: "main", title: "fix(deps): x", dryRun: false });
  };
  return { api, go, pulls, refs, commits, writes };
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
    gh.commits.set("human", { message: "make the build pass", tree: { sha: "T1" } });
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
    const newer = { ...PLAN, fixes: [{ ...PLAN.fixes[0], target: "2.1.1" }] };
    expect((await gh.go(newer, workspace("2.1.1"))).message).toBe("Opened #2 with 1 update.");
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
});
