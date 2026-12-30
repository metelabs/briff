import semver from "semver";

import { accepts, installsOf, lineOf, resolveFrom, folderOf, SECTIONS, type Lock } from "./lock";
import { raisedSpec } from "./manifest";
import { NPM_NAME, type FixPlan, type PlannedFix } from "./plan";

// Which updates a project is offered besides the security ones: the packages its package.json files
// name, to the newest release on the installed release line.

/** What the registry says about a package: `npm view <name> versions time dist-tags --json`. */
export interface Releases {
  versions: string[];
  /** When each version was published. */
  time: Record<string, string>;
  latest: string | null;
}

/** A release waits this long: a hijacked one is mostly found and pulled within days. */
export const MIN_AGE_DAYS = 7;

/** Releases published after this moment are not proposed. */
export const releasedBefore = (now: number): Date => new Date(now - MIN_AGE_DAYS * 86_400_000);

/** Checks npm's answer; null when it does not say when each version came out. */
export function parseReleases(value: unknown): Releases | null {
  if (typeof value !== "object" || value === null) return null;
  const { versions, time, "dist-tags": tags } = value as Record<string, unknown>;
  // npm gives the only version of a package as a plain string.
  const list = typeof versions === "string" ? [versions] : versions;
  if (!Array.isArray(list) || typeof time !== "object" || time === null) return null;
  const latest = (tags as Record<string, unknown> | undefined)?.latest;
  return {
    versions: list.filter((v): v is string => typeof v === "string"),
    time: time as Record<string, string>,
    latest: typeof latest === "string" ? semver.valid(latest) : null,
  };
}

/** The newest release on the installed line that is old enough and allowed; null when there is none above it. */
export function newestOnLine(
  installed: string,
  releases: Releases,
  before: Date,
  allowed: (version: string) => boolean = () => true
): string | null {
  const line = lineOf(installed);
  const { latest } = releases;
  const found = releases.versions.filter(
    (v) =>
      semver.valid(v) === v &&
      semver.prerelease(v) === null &&
      lineOf(v) === line &&
      semver.gt(v, installed) &&
      Date.parse(releases.time[v] ?? "") <= before.getTime() &&
      // Published but not yet what `npm install` gives: a staged release.
      !(latest && lineOf(latest) === line && semver.gt(v, latest)) &&
      allowed(v)
  );
  return found.sort(semver.rcompare)[0] ?? null;
}

export interface Candidate {
  package: string;
  installed: string;
  /** Every requirement of the project's own package.json files that led to this version. */
  specs: string[];
}

/** The versions the project's own package.json files ask for, without git, file and workspace ones. */
export function directInstalls(lock: Lock): Candidate[] {
  const found = new Map<string, Candidate>();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (folderOf(path) !== null) continue;
    for (const [folder, spec] of SECTIONS.flatMap((s) => Object.entries(entry[s] ?? {}))) {
      const at = resolveFrom(lock, path, folder);
      const install = at ? lock.packages[at] : undefined;
      if (!install?.version || install.link || semver.valid(install.version) !== install.version)
        continue;
      if (semver.prerelease(install.version) || !accepts(spec, install.version)) continue;
      const name = install.name ?? folder;
      if (!NPM_NAME.test(name)) continue;
      const key = `${name}\0${install.version}`;
      const known = found.get(key) ?? { package: name, installed: install.version, specs: [] };
      found.set(key, { ...known, specs: [...known.specs, spec] });
    }
  }
  return [...found.values()];
}

const PARALLEL = 8;

/**
 * The updates of one project. A package with an open advisory is left to the security updates, so
 * that the two pull requests never argue about it.
 */
export async function routineUpdates(
  lock: Lock,
  plan: Pick<FixPlan, "fixes" | "manual">,
  releasesOf: (name: string) => Promise<Releases | null>,
  before: Date
): Promise<{
  updates: PlannedFix[];
  /** Packages the registry told nothing useful about. */
  unknown: string[];
  /** For one of them only because it did not answer now. */
  outage: boolean;
}> {
  const vulnerable = new Set(
    [...plan.fixes, ...plan.manual]
      .filter((f) => installsOf(lock, f.package).some((i) => i.version === f.installed))
      .map((f) => f.package)
  );
  const waiting = directInstalls(lock)
    .filter((c) => !vulnerable.has(c.package))
    .sort((a, b) => a.package.localeCompare(b.package) || semver.compare(a.installed, b.installed));
  const updates: PlannedFix[] = [];
  const unknown = new Set<string>();
  let outage = false;
  const next = async (candidates: Candidate[]): Promise<void> => {
    for (let c = candidates.shift(); c; c = candidates.shift()) {
      const releases = await releasesOf(c.package).catch((err: unknown) => {
        // No such package or no access stays that way; anything else may work in the next run.
        if (!/\bE40[134]\b/.test(String(err))) outage = true;
        return null;
      });
      // An answer without dates is how some private registries are, so it is no outage either.
      if (!releases) unknown.add(c.package);
      // A range like `<1.5` was written to keep the package there.
      const allowed = (v: string) => c.specs.every((s) => accepts(s, v) || raisedSpec(s, v));
      const target = releases && newestOnLine(c.installed, releases, before, allowed);
      if (!target) continue;
      updates.push({ package: c.package, installed: c.installed, target, advisories: [] });
    }
  };
  const queue = [...waiting];
  await Promise.all(Array.from({ length: PARALLEL }, () => next(queue)));
  const order = new Map(waiting.map((c, i) => [`${c.package}\0${c.installed}`, i]));
  const place = (u: PlannedFix) => order.get(`${u.package}\0${u.installed}`) ?? 0;
  return {
    updates: updates.sort((a, b) => place(a) - place(b)),
    unknown: [...unknown].sort(),
    outage,
  };
}
