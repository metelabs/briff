import { createHash } from "node:crypto";

import { isReached } from "@scan/dirs";

import type { FileChange, GitHub, PullRequest } from "./github";
import { installsOf, parseLock } from "./lock";
import type { FixPlan, ManualFix } from "./plan";
import { keysOf, markedKeys, markerOf, pullRequestBody, type ProjectReport } from "./report";
import { applyFixes, type Project } from "./update";

export const BRANCH = "briff/security-updates";
/** Ends the message of every commit the action makes: any other commit on the branch is someone's. */
const TRAILER = "Briff-Fix: true";
/** The job may be cut off by its own limit; what is left waits for the next run. */
const UPDATE_MS = 10 * 60_000;

export interface Workspace {
  /** The checked-out commit. */
  head: string;
  /** Every tracked file. */
  files: readonly string[];
  read(path: string): string;
  write(path: string, text: string): void;
  npmUpdate(dir: string, names: readonly string[]): Promise<void>;
}

export interface Options {
  base: string;
  title: string;
  dryRun: boolean;
}

export interface Outcome {
  /** One sentence for the log and the summary. */
  message: string;
  /** The table of updates, for the job summary; empty when there is nothing to list. */
  details: string;
  pullRequest: PullRequest | null;
}

/** The directory of a package-lock.json that Briff scans too; null for any other file. */
const lockDir = (path: string): string | null => {
  const dirs = path.split("/");
  return dirs.pop() === "package-lock.json" && isReached(dirs) ? dirs.join("/") : null;
};

const within = (dir: string, path: string): string => (dir ? `${dir}/${path}` : path);

const blobSha = (text: string): string => {
  const bytes = Buffer.from(text, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
};

/** Every npm project of the repository, with the planned fixes applied to its files. */
async function updateProjects(
  workspace: Workspace,
  plan: FixPlan,
  now: () => number
): Promise<{ projects: ProjectReport[]; manual: ManualFix[]; files: FileChange[]; old: string[] }> {
  const until = now() + UPDATE_MS;
  const touched = new Map<string, string>();
  const read = (path: string) => workspace.read(path);
  const write = (path: string, text: string) => {
    if (!touched.has(path)) touched.set(path, read(path));
    workspace.write(path, text);
  };
  const projects: ProjectReport[] = [];
  const old: string[] = [];
  const manual = new Set<ManualFix>();
  for (const dir of workspace.files.flatMap((f) => lockDir(f) ?? [])) {
    const path = within(dir, "package-lock.json");
    const text = read(path);
    const lock = parseLock(text);
    if (!lock) {
      old.push(path);
      continue;
    }
    for (const m of plan.manual) {
      if (installsOf(lock, m.package).some((i) => i.version === m.installed)) manual.add(m);
    }
    touched.set(path, text);
    const project: Project = {
      read: (file) => read(within(dir, file)),
      write: (file, content) => write(within(dir, file), content),
      npmUpdate: (names) => workspace.npmUpdate(dir, names),
    };
    projects.push({ dir, ...(await applyFixes(project, plan.fixes, () => now() < until)) });
  }
  const files = [...touched].flatMap(([path, before]) => {
    const text = read(path);
    return text === before ? [] : [{ path, text }];
  });
  return { projects, manual: [...manual], files, old };
}

export async function run(
  plan: FixPlan,
  workspace: Workspace,
  github: GitHub,
  options: Options,
  now: () => number = Date.now
): Promise<Outcome> {
  const say = (message: string, details = "", pullRequest: PullRequest | null = null): Outcome => ({
    message,
    details,
    pullRequest,
  });
  if (!plan.watched) return say(`Briff does not check ${plan.repo}: add it to a stream first.`);
  if (!workspace.files.some((f) => lockDir(f) !== null))
    return say("No package-lock.json here. briff-fix updates npm projects only.");

  const { projects, manual, files, old } = await updateProjects(workspace, plan, now);
  const notes = old.map(
    (path) => `\n\n\`${path}\` was written by npm 6 or older; npm 7 or newer can update it.`
  );
  const text = (rows?: number) =>
    pullRequestBody(projects, manual, plan.otherPackages, rows) + notes.join("");
  const waiting = projects.some((p) => p.skipped.length > 0) || manual.length > 0;
  const keys = keysOf(projects);
  const counted = `${keys.length} ${keys.length === 1 ? "update" : "updates"}`;
  const details = keys.length > 0 || waiting ? text(Infinity) : "";
  if (options.dryRun)
    return say(`Dry run: ${counted} would be proposed. Nothing was changed.`, details);

  const [open] = await github.pulls("open", BRANCH, options.base);
  const head = await github.branchHead(BRANCH);
  const last = head ? await github.commit(head) : null;
  const theirs = last !== null && !last.message.trimEnd().endsWith(TRAILER);
  if (theirs)
    return say(
      open
        ? `#${open.number} has a commit that is not from briff-fix, so it is left as it is.`
        : `The branch ${BRANCH} has a commit that is not from briff-fix. Delete the branch to go on.`,
      details,
      open ?? null
    );

  if (keys.length === 0 || files.length === 0) {
    // An update that only failed this time still needs the pull request that has it.
    if (projects.some((p) => p.skipped.length > 0))
      return say("No update could be made; see the reasons below.", details, open ?? null);
    if (!open)
      return say(
        manual.length > 0 ? "Nothing to update automatically." : "Nothing to update.",
        details
      );
    // Without its marker, so closing it here is not taken for someone's "no".
    await github.updatePull(open.number, { body: "These packages are no longer vulnerable here." });
    await github.comment(open.number, "Closed by briff-fix: nothing is left to update.");
    await github.updatePull(open.number, { state: "closed" });
    await github.deleteBranch(BRANCH);
    return say(`Closed #${open.number}: nothing is left to update.`, details);
  }

  if (!open) {
    const refused = (await github.pulls("closed", BRANCH, options.base))
      .filter((p) => p.merged_at === null)
      .flatMap((p) => markedKeys(p.body) ?? []);
    if (keys.every((key) => refused.includes(key)))
      return say(
        "These updates were closed without merging, so they are not proposed again.",
        details
      );
  }

  const body = `${text()}\n\n${markerOf(keys)}`;
  const current =
    open && last
      ? await github.blobs(
          last.tree.sha,
          files.map((f) => f.path)
        )
      : null;
  const same =
    current !== null &&
    // Fewer files than before is a change too.
    JSON.stringify(markedKeys(open?.body)) === JSON.stringify(keys) &&
    files.every((f) => current.get(f.path) === blobSha(f.text));
  if (!same) {
    const commit = await github.createCommit(
      workspace.head,
      files,
      `${options.title}\n\nSecurity updates found by Briff: ${keys.length}.\n\n${TRAILER}`
    );
    await github.setBranch(BRANCH, commit, head !== null);
  }
  if (!open) {
    const made = await github.openPull(options.title, body, BRANCH, options.base);
    return say(`Opened #${made.number} with ${counted}.`, details, made);
  }
  if (open.body !== body) await github.updatePull(open.number, { body });
  return say(same ? `#${open.number} is up to date.` : `Updated #${open.number}.`, details, open);
}
