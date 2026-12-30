import { createHash } from "node:crypto";

import { isReached } from "@scan/dirs";

import type { FileChange, GitHub, PullRequest } from "./github";
import { installsOf, parseLock } from "./lock";
import type { FixPlan, ManualFix } from "./plan";
import { releasedBefore, routineUpdates, type Releases } from "./routine";
import {
  fixKey,
  keysOf,
  markedKeys,
  markerOf,
  pullRequestBody,
  type Kind,
  type ProjectReport,
} from "./report";
import { applyFixes, type Project } from "./update";

/** What differs between the two pull requests briff-fix keeps. */
const KINDS = {
  security: {
    branch: "briff/security-updates",
    commit: "Security updates found by Briff",
    done: "These packages are no longer vulnerable here.",
  },
  routine: {
    branch: "briff/routine-updates",
    commit: "Routine updates",
    done: "These packages are up to date here.",
  },
} as const satisfies Record<Kind, unknown>;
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
  npmUpdate(dir: string, names: readonly string[], before?: Date): Promise<void>;
  releases(dir: string, name: string): Promise<Releases | null>;
}

export interface Options {
  kind: Kind;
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
  refused: ReadonlySet<string>,
  kind: Kind,
  now: () => number
): Promise<{
  projects: ProjectReport[];
  manual: ManualFix[];
  files: FileChange[];
  old: string[];
  unknown: string[];
  outage: boolean;
}> {
  const before = kind === "routine" ? releasedBefore(now()) : undefined;
  const unknown = new Set<string>();
  let outage = false;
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
    for (const m of kind === "security" ? plan.manual : []) {
      if (installsOf(lock, m.package).some((i) => i.version === m.installed)) manual.add(m);
    }
    touched.set(path, text);
    const project: Project = {
      read: (file) => read(within(dir, file)),
      write: (file, content) => write(within(dir, file), content),
      npmUpdate: (names) => workspace.npmUpdate(dir, names, before),
    };
    let planned = plan.fixes;
    if (before) {
      const found = await routineUpdates(lock, plan, (n) => workspace.releases(dir, n), before);
      planned = found.updates;
      for (const name of found.unknown) unknown.add(name);
      outage ||= found.outage;
    }
    const declined = planned.filter(
      (fix) =>
        refused.has(fixKey(dir, fix)) &&
        installsOf(lock, fix.package).some((i) => i.version === fix.installed)
    );
    const wanted = planned.filter((fix) => !refused.has(fixKey(dir, fix)));
    projects.push({
      dir,
      declined,
      ...(await applyFixes(project, wanted, () => now() < until, kind === "routine")),
    });
  }
  const files = [...touched].flatMap(([path, before]) => {
    const text = read(path);
    return text === before ? [] : [{ path, text }];
  });
  return { projects, manual: [...manual], files, old, unknown: [...unknown], outage };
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
  const { branch, commit: subject, done } = KINDS[options.kind];
  if (!plan.watched) return say(`Briff does not check ${plan.repo}: add it to a stream first.`);
  if (!workspace.files.some((f) => lockDir(f) !== null))
    return say("No package-lock.json here. briff-fix updates npm projects only.");

  const [open] = await github.pulls("open", branch, options.base);
  const head = await github.branchHead(branch);
  const last = head ? await github.commit(head) : null;
  if (last && !last.message.trimEnd().endsWith(TRAILER))
    return say(
      open
        ? `#${open.number} has a commit that is not from briff-fix, so it is left as it is.`
        : `The branch ${branch} has a commit that is not from briff-fix. Delete the branch to go on.`,
      "",
      open ?? null
    );
  const refused = new Set(
    (await github.pulls("closed", branch, options.base))
      .filter((p) => p.merged_at === null)
      .flatMap((p) => markedKeys(p.body) ?? [])
  );

  const { projects, manual, files, old, unknown, outage } = await updateProjects(
    workspace,
    plan,
    refused,
    options.kind,
    now
  );
  const notes = [
    ...old.map(
      (path) => `\n\n\`${path}\` was written by npm 6 or older; npm 7 or newer can update it.`
    ),
    ...(unknown.length > 0
      ? [
          `\n\nThe registry did not say which versions of these exist, or since when: ${unknown.map((n) => `\`${n}\``).join(", ")}.`,
        ]
      : []),
  ];
  const text = (rows?: number) =>
    pullRequestBody(
      projects,
      manual,
      options.kind === "security" ? plan.otherPackages : 0,
      rows,
      options.kind
    ) + notes.join("");
  const waiting =
    projects.some((p) => p.skipped.length + p.declined.length > 0) ||
    manual.length > 0 ||
    unknown.length > 0;
  const keys = keysOf(projects);
  const counted = `${keys.length} ${keys.length === 1 ? "update" : "updates"}`;
  const details = keys.length > 0 || waiting ? text(Infinity) : "";
  if (options.dryRun)
    return say(`Dry run: ${counted} would be proposed. Nothing was changed.`, details);

  // Its updates of the packages that could not be looked up would be lost.
  if (open && outage)
    return say(
      `The registry did not answer for every package, so #${open.number} is left as it is.`,
      details,
      open
    );

  if (keys.length === 0 || files.length === 0) {
    // An update that only failed this time still needs the pull request that has it.
    const proposed = markedKeys(open?.body) ?? [];
    const failed = projects.flatMap((p) => p.skipped.map((s) => fixKey(p.dir, s.fix)));
    if (open ? failed.some((key) => proposed.includes(key)) : failed.length > 0)
      return say("No update could be made; see the reasons below.", details, open ?? null);
    if (!open)
      return say(
        projects.some((p) => p.declined.length > 0)
          ? "These updates were closed without merging, so they are not proposed again."
          : manual.length > 0
            ? "Nothing to update automatically."
            : "Nothing to update.",
        details
      );
    // Without its marker, so closing it here is not taken for someone's "no".
    await github.updatePull(open.number, { body: done });
    await github.comment(open.number, "Closed by briff-fix: nothing is left to update.");
    await github.updatePull(open.number, { state: "closed" });
    await github.moveBranch(branch, head, null);
    return say(`Closed #${open.number}: nothing is left to update.`, details);
  }

  const body = `${text()}\n\n${markerOf(keys)}`;
  const current = open && last ? await github.changedFiles(last) : null;
  const same =
    current !== null &&
    JSON.stringify(markedKeys(open?.body)) === JSON.stringify(keys) &&
    // A file the default branch has caught up with must leave the pull request too.
    current.size === files.length &&
    files.every((f) => current.get(f.path) === blobSha(f.text));
  if (!same) {
    const commit = await github.createCommit(
      workspace.head,
      files,
      `${options.title}\n\n${subject}: ${keys.length}.\n\n${TRAILER}`
    );
    await github.moveBranch(branch, head, commit);
  }
  if (!open) {
    const made = await github.openPull(options.title, body, branch, options.base);
    return say(`Opened #${made.number} with ${counted}.`, details, made);
  }
  if (open.body !== body) await github.updatePull(open.number, { body });
  return say(same ? `#${open.number} is up to date.` : `Updated #${open.number}.`, details, open);
}
