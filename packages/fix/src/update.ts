import semver from "semver";

import {
  accepts,
  dependentsOf,
  directLines,
  folderOf,
  installsOf,
  lineOf,
  parseLock,
  peerConflicts,
  type Dependent,
  type Installed,
  type Lock,
} from "./lock";
import { raisedSpec, replaceSpec } from "./manifest";
import type { PlannedFix } from "./plan";

// Applies the planned fixes to one project, one package at a time, and keeps a package's change
// only when the lockfile shows that it worked.

/** The project's files and npm; paths are relative to the project's directory. */
export interface Project {
  read(path: string): string;
  write(path: string, text: string): void;
  /** `npm update <names>` on the lockfile only; throws with npm's message. */
  npmUpdate(names: readonly string[]): Promise<void>;
}

export type SkipReason =
  /** A package.json asks for it in a form that has no version to raise. */
  | { kind: "manifest"; spec: string }
  /** The packages that need it do not accept the fixed version. */
  | { kind: "held"; by: string[] }
  /** npm would only do it with a new major version of this package. */
  | { kind: "major"; name: string }
  /** `name` would stand next to a version of `peer` that it does not work with. */
  | { kind: "peer"; name: string; peer: string; spec: string }
  | { kind: "npm"; message: string }
  | { kind: "time" };

export interface AppliedFix {
  fix: PlannedFix;
  /** The versions installed instead. */
  to: string[];
}

export interface SkippedFix {
  fix: PlannedFix;
  reason: SkipReason;
}

/** Another package whose version changed along with the fixes. */
export interface MovedPackage {
  name: string;
  from: string[];
  to: string[];
}

export interface UpdateResult {
  applied: AppliedFix[];
  skipped: SkippedFix[];
  moved: MovedPackage[];
}

const LOCK = "package-lock.json";
/** A fix can need its parent updated, and that one its own parent. */
const ROUNDS = 4;

const manifestOf = (path: string): string =>
  path === "" ? "package.json" : `${path}/package.json`;

function readLock(project: Project): Lock {
  const lock = parseLock(project.read(LOCK));
  if (!lock)
    throw new Error("package-lock.json has no packages list; update it with npm 7 or newer.");
  return lock;
}

const linesOf = (lock: Lock, name: string): Set<string> =>
  new Set(installsOf(lock, name).map((i) => lineOf(i.version)));

/**
 * Which versions of `name` each package that needs it got, per name it is installed under: one
 * package can ask for it twice, through an alias. An update can move a package to another folder,
 * so one that is not at its old path is looked up by its name.
 */
function versionsUsed(
  lock: Lock,
  name: string
): (dependent: Dependent, install: Installed) => ReadonlySet<string> {
  const used = new Map<string, Set<string>>();
  const byPath = (d: Dependent, i: Installed) => `path\0${d.path}\0${i.folder}`;
  const byName = (d: Dependent, i: Installed) => `name\0${d.folder}\0${i.folder}`;
  for (const install of installsOf(lock, name)) {
    for (const dependent of dependentsOf(lock, install.path)) {
      for (const key of [byPath(dependent, install), byName(dependent, install)])
        used.set(key, (used.get(key) ?? new Set()).add(install.version));
    }
  }
  return (dependent, install) =>
    used.get(byPath(dependent, install)) ??
    (dependent.folder === null ? undefined : used.get(byName(dependent, install))) ??
    new Set();
}

/** Whether a package that could have stayed on its release line of `name` was given another one. */
function crossedLine(before: Lock, after: Lock, name: string, targets: readonly string[]): boolean {
  const usedBefore = versionsUsed(before, name);
  return installsOf(after, name).some((install) =>
    dependentsOf(after, install.path).some((dependent) => {
      const old = [...usedBefore(dependent, install)];
      const line = lineOf(install.version);
      return (
        old.length > 0 &&
        !old.some((version) => lineOf(version) === line) &&
        // An updated package that now asks for the other line made that choice itself.
        [...old, ...targets].some(
          (version) =>
            old.some((o) => lineOf(o) === lineOf(version)) && accepts(dependent.spec, version)
        )
      );
    })
  );
}

interface Open {
  fix: PlannedFix;
  install: Installed;
}

/** The fixes whose vulnerable version is still installed, or replaced by one older than the fix. */
function openFixes(lock: Lock, before: Lock, fixes: readonly PlannedFix[]): Open[] {
  return fixes.flatMap((fix) => {
    const known = new Set(installsOf(before, fix.package).map((i) => i.version));
    const used = versionsUsed(before, fix.package);
    /** An older copy that was there already is no fix for a package that used the vulnerable one. */
    const replaced = (install: Installed) =>
      dependentsOf(lock, install.path).some((dependent) => {
        const old = used(dependent, install);
        return old.has(fix.installed) && !old.has(install.version);
      });
    return installsOf(lock, fix.package)
      .filter(
        (i) =>
          i.version === fix.installed ||
          (lineOf(i.version) === lineOf(fix.installed) &&
            semver.lt(i.version, fix.target) &&
            (!known.has(i.version) || replaced(i)))
      )
      .map((install) => ({ fix, install }));
  });
}

/** Updates packages (all planned versions of each) on top of the current files. */
async function updatePackages(
  project: Project,
  fixes: readonly PlannedFix[]
): Promise<SkipReason | null> {
  const before = readLock(project);
  /** Release lines installed before, for every package npm is asked to update. */
  const lines = new Map<string, Set<string>>();
  const folders = new Set<string>();
  const holders = new Set<string>();
  const ask = (folder: string, name: string) => {
    folders.add(folder);
    if (!lines.has(name)) lines.set(name, linesOf(before, name));
  };

  let lock = before;
  for (let round = 0; round < ROUNDS; round++) {
    const open = openFixes(lock, before, fixes);
    if (open.length === 0) break;
    const size = folders.size;
    let edited = false;
    holders.clear();
    for (const { fix, install } of open) {
      ask(install.folder, fix.package);
      let level: string[] = [];
      for (const dependent of dependentsOf(lock, install.path)) {
        if (accepts(dependent.spec, fix.target)) continue;
        if (dependent.folder !== null) {
          level.push(dependent.path);
          const { name, version } = lock.packages[dependent.path];
          holders.add(`${name ?? dependent.folder}@${version}`);
          continue;
        }
        if (dependent.section === "peerDependencies") continue;
        const file = manifestOf(dependent.path);
        const spec = raisedSpec(dependent.spec, fix.target);
        const next =
          spec &&
          replaceSpec(project.read(file), dependent.section, install.folder, dependent.spec, spec);
        if (!next) return { kind: "manifest", spec: dependent.spec };
        project.write(file, next);
        edited = true;
      }
      // A package that asks for the old version moves too, and with each round one more level above it.
      const seen = new Set<string>();
      for (let depth = 0; depth <= round && level.length > 0; depth++) {
        for (const path of level) {
          seen.add(path);
          const folder = folderOf(path) ?? path;
          ask(folder, lock.packages[path].name ?? folder);
        }
        level = level
          .flatMap((path) => dependentsOf(lock, path))
          .flatMap((d) => (d.folder !== null && !seen.has(d.path) ? [d.path] : []));
      }
    }
    if (round > 0 && folders.size === size && !edited) break;
    try {
      await project.npmUpdate([...folders]);
    } catch (err) {
      return { kind: "npm", message: err instanceof Error ? err.message : String(err) };
    }
    lock = readLock(project);
  }

  if (openFixes(lock, before, fixes).length > 0) return { kind: "held", by: [...holders].sort() };
  // A wide requirement (`>=1`) lets npm go to a new major version: not in a security update.
  for (const [name, known] of lines) {
    if ([...linesOf(lock, name)].some((line) => !known.has(line))) return { kind: "major", name };
    const targets = fixes.filter((f) => f.package === name).map((f) => f.target);
    if (crossedLine(before, lock, name, targets)) return { kind: "major", name };
  }
  // Nor may npm move another package the project asks for itself. What an updated package brings
  // along for its own use is that package's choice.
  const direct = directLines(before);
  for (const [key, { name, line }] of directLines(lock)) {
    if ((direct.get(key)?.line ?? line) !== line) return { kind: "major", name };
  }
  // npm does not enforce these with `legacy-peer-deps`, and package families rely on them.
  const known = new Set(peerConflicts(before).map((c) => `${c.path}\0${c.peer}`));
  const conflict = peerConflicts(lock).find((c) => !known.has(`${c.path}\0${c.peer}`));
  if (conflict)
    return { kind: "peer", name: conflict.name, peer: conflict.peer, spec: conflict.spec };
  return null;
}

/** A git or file dependency can carry a version that is none. */
function byVersion(a: string, b: string): number {
  return semver.valid(a) && semver.valid(b) ? semver.compare(a, b) : a.localeCompare(b);
}

function versionsByName(lock: Lock): Map<string, string[]> {
  const versions = new Map<string, Set<string>>();
  for (const [path, { name, version, link }] of Object.entries(lock.packages)) {
    const folder = folderOf(path);
    if (!folder || link || !version) continue;
    const real = name ?? folder;
    versions.set(real, (versions.get(real) ?? new Set()).add(version));
  }
  return new Map([...versions].map(([name, set]) => [name, [...set].sort(byVersion)]));
}

function movedPackages(before: Lock, after: Lock, fixed: ReadonlySet<string>): MovedPackage[] {
  const from = versionsByName(before);
  const to = versionsByName(after);
  return [...new Set([...from.keys(), ...to.keys()])]
    .sort()
    .map((name) => ({ name, from: from.get(name) ?? [], to: to.get(name) ?? [] }))
    .filter((m) => !fixed.has(m.name) && m.from.join() !== m.to.join());
}

/** Whether an update failed for the version of another package, which may be waiting for this one. */
const needsAnother = (reason: SkipReason): boolean =>
  reason.kind === "peer" || (reason.kind === "npm" && /\bERESOLVE\b/.test(reason.message));

export async function applyFixes(
  project: Project,
  planned: readonly PlannedFix[],
  timeLeft: () => boolean = () => true,
  /** Try all at once and split only what fails: fewer npm runs, and package families stay together. */
  together = false
): Promise<UpdateResult> {
  const start = readLock(project);
  const present = planned.filter((fix) =>
    installsOf(start, fix.package).some((i) => i.version === fix.installed)
  );
  const manifests = Object.keys(start.packages)
    .filter((path) => !path.includes("node_modules/"))
    .map(manifestOf);
  const snapshot = () => new Map([LOCK, ...manifests].map((file) => [file, project.read(file)]));

  /** What could not be updated; the files are as they were before for these. */
  const attempt = async (names: readonly string[]): Promise<SkippedFix[]> => {
    if (names.length === 0) return [];
    const fixes = present.filter((f) => names.includes(f.package));
    const saved = snapshot();
    const reason: SkipReason | null = timeLeft()
      ? await updatePackages(project, fixes)
      : { kind: "time" };
    if (!reason) return [];
    for (const [file, text] of saved) if (project.read(file) !== text) project.write(file, text);
    if (names.length === 1 || reason.kind === "time") return fixes.map((fix) => ({ fix, reason }));
    const half = Math.ceil(names.length / 2);
    return [...(await attempt(names.slice(0, half))), ...(await attempt(names.slice(half)))];
  };

  const names = [...new Set(present.map((f) => f.package))];
  let skipped: SkippedFix[] = [];
  if (together) {
    skipped = await attempt(names);
    // Splitting parts packages that only move together: those get another try, without the rest.
    const waiting = new Set(
      skipped.filter((s) => needsAnother(s.reason)).map((s) => s.fix.package)
    );
    if (waiting.size > 0)
      skipped = [
        ...skipped.filter((s) => !waiting.has(s.fix.package)),
        ...(await attempt([...waiting])),
      ];
  } else {
    for (const name of names) skipped.push(...(await attempt([name])));
  }

  // A later update may have closed what an earlier one could not, so the final file decides.
  const end = readLock(project);
  const open = new Set(openFixes(end, start, present).map((o) => o.fix));
  const closed = present.filter((fix) => !open.has(fix));
  return {
    applied: closed.map((fix) => ({
      fix,
      to: [
        ...new Set(
          installsOf(end, fix.package)
            .map((i) => i.version)
            .filter((v) => lineOf(v) === lineOf(fix.installed) && semver.gte(v, fix.target))
        ),
      ].sort(semver.compare),
    })),
    skipped: skipped.filter((s) => open.has(s.fix)),
    moved: movedPackages(start, end, new Set(closed.map((fix) => fix.package))),
  };
}
