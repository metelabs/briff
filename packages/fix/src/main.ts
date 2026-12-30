import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { GitHub } from "./github";
import { npmReleases, npmUpdate } from "./npm";
import { parsePlan, type FixPlan } from "./plan";
import type { Kind } from "./report";
import { run, type Workspace } from "./run";

const input = (name: string): string => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();

const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

/** A workflow command's text on one line. */
const command = (text: string): string =>
  text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");

async function askBriff(url: string, token: string, repo: string): Promise<FixPlan> {
  const address = new URL("/api/fixes", url);
  address.searchParams.set("repo", repo);
  if (address.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(address.hostname))
    throw new Error("briff-url must start with https://: the token goes there.");
  for (let attempt = 1; ; attempt++) {
    let failure: string;
    try {
      const res = await fetch(address, {
        headers: { authorization: `Bearer ${token}`, "user-agent": "briff-fix" },
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) return parsePlan(await res.json());
      if (res.status === 401)
        throw new Refused(
          "Briff refused the token. briff-token must be a read token (Settings → Coding agents) whose creator is still a member."
        );
      if (res.status === 404)
        throw new Refused(
          `Briff has no repo named ${repo}. Connect it, or give its name in Briff as the input "repo".`
        );
      failure = `Briff answered ${res.status}`;
      if (res.status < 500) throw new Refused(failure);
    } catch (err) {
      if (err instanceof Refused || attempt === 3) throw err;
      failure = err instanceof Error ? err.message : String(err);
    }
    if (attempt === 3) throw new Error(failure);
    await new Promise((done) => setTimeout(done, attempt * 5_000));
  }
}

class Refused extends Error {}

function defaultBranch(): string {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8")) as {
    repository?: { default_branch?: string };
  };
  const name = event.repository?.default_branch;
  if (!name) throw new Error("The workflow's event does not name the default branch.");
  if (process.env.GITHUB_REF !== `refs/heads/${name}`)
    throw new Error(
      `Run briff-fix on ${name} only (on: schedule or workflow_dispatch), not on ${process.env.GITHUB_REF}.`
    );
  return name;
}

const TITLES: Record<Kind, string> = {
  security: "fix(deps): update vulnerable packages",
  routine: "chore(deps): update packages",
};

async function main(): Promise<void> {
  const token = input("briff-token");
  if (!token) throw new Error("briff-token is empty. Is the secret set for this repository?");
  const kind = input("updates") || "security";
  if (kind !== "security" && kind !== "routine")
    throw new Error(`updates must be "security" or "routine", not "${kind}".`);
  const base = defaultBranch();
  const root = process.env.GITHUB_WORKSPACE ?? process.cwd();
  let head: string;
  try {
    head = git(root, "rev-parse", "HEAD").trim();
  } catch {
    throw new Error("The repository is not checked out. Add actions/checkout before briff-fix.");
  }
  if (git(root, "status", "--porcelain", "--untracked-files=no").trim())
    throw new Error("Files were changed before briff-fix ran. Give it a job of its own.");

  const plan = await askBriff(input("briff-url"), token, input("repo"));
  const workspace: Workspace = {
    head,
    files: git(root, "ls-files", "-z").split("\0").filter(Boolean),
    read: (file) => readFileSync(path.join(root, file), "utf8"),
    write: (file, text) => writeFileSync(path.join(root, file), text),
    npmUpdate: (dir, names, before) => npmUpdate(path.join(root, dir), names, before),
    releases: (dir, name) => npmReleases(path.join(root, dir), name),
  };
  const outcome = await run(
    plan,
    workspace,
    new GitHub(
      process.env.GITHUB_API_URL ?? "https://api.github.com",
      process.env.GITHUB_GRAPHQL_URL ?? "https://api.github.com/graphql",
      process.env.GITHUB_REPOSITORY ?? "",
      input("github-token")
    ),
    {
      base,
      kind,
      title: input("title").replace(/\s+/g, " ") || TITLES[kind],
      dryRun: input("dry-run") === "true",
    }
  );
  console.log(outcome.message);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### briff-fix\n\n${outcome.message}\n\n${outcome.details}\n`
    );
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `pull-request-url=${outcome.pullRequest?.html_url ?? ""}\n`
    );
}

/** Where to click for the one GitHub setting every new user meets. */
function hint(message: string): string {
  return /not permitted to create/i.test(message)
    ? `${message} Turn it on: the repository's Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests.`
    : message;
}

main().catch((err: unknown) => {
  console.log(
    `::error title=briff-fix::${command(hint(err instanceof Error ? err.message : String(err)))}`
  );
  process.exitCode = 1;
});
