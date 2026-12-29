import semver from "semver";

// Reading package-lock.json (v2 and v3): which versions are installed, and who asks for them.

export interface LockEntry {
  version?: string;
  /** The real name when the folder is an alias (`"foo": "npm:bar@1"`). */
  name?: string;
  link?: boolean;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export interface Lock {
  packages: Record<string, LockEntry>;
}

const MODULES = "node_modules/";

/** Null for a lockfile without the `packages` list (npm 6 and older). */
export function parseLock(text: string): Lock | null {
  const data = JSON.parse(text) as { packages?: unknown } | null;
  return data && typeof data.packages === "object" && data.packages !== null
    ? { packages: data.packages as Record<string, LockEntry> }
    : null;
}

/** The folder name below the last `node_modules/`; null for the project and its workspaces. */
export function folderOf(path: string): string | null {
  const at = path.lastIndexOf(MODULES);
  return at === -1 ? null : path.slice(at + MODULES.length);
}

export interface Installed {
  path: string;
  /** What npm calls it in this project: the alias when there is one. */
  folder: string;
  version: string;
}

export function installsOf(lock: Lock, name: string): Installed[] {
  return Object.entries(lock.packages).flatMap(([path, entry]) => {
    const folder = folderOf(path);
    if (!folder || entry.link || !entry.version) return [];
    return (entry.name ?? folder) === name ? [{ path, folder, version: entry.version }] : [];
  });
}

/** Where `folder` resolves from the package at `from`: its own node_modules, then each one above. */
export function resolveFrom(lock: Lock, from: string, folder: string): string | null {
  let dir = from;
  for (;;) {
    const candidate = dir === "" ? `${MODULES}${folder}` : `${dir}/${MODULES}${folder}`;
    if (lock.packages[candidate]) return candidate;
    if (dir === "") return null;
    // `a/node_modules/b` -> `a`; a workspace `packages/x` -> the root.
    const at = dir.lastIndexOf(`/${MODULES}`);
    dir = at !== -1 ? dir.slice(0, at) : "";
  }
}

const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Dependent {
  path: string;
  /** Null for a package.json of this project; else the folder of the package that asks. */
  folder: string | null;
  section: Section;
  spec: string;
}

/** The packages whose requirement led to the install at `target`. */
export function dependentsOf(lock: Lock, target: string): Dependent[] {
  const wanted = folderOf(target);
  if (!wanted) return [];
  return Object.entries(lock.packages).flatMap(([path, entry]) => {
    const folder = folderOf(path);
    // Development dependencies count only for the project's own package.json files.
    const sections = folder === null ? SECTIONS : SECTIONS.filter((s) => s !== "devDependencies");
    return sections.flatMap((section) => {
      const spec = entry[section]?.[wanted];
      return spec !== undefined && resolveFrom(lock, path, wanted) === target
        ? [{ path, folder, section, spec }]
        : [];
    });
  });
}

/** Whether a requirement lets npm install `version`; anything but a version range does not. */
export function accepts(spec: string, version: string): boolean {
  const range = /^npm:(?:@[^/]+\/)?[^@]+@(.+)$/.exec(spec)?.[1] ?? spec;
  return semver.validRange(range) !== null && semver.satisfies(version, range);
}

/** 9.4.1 -> 9, 0.4.2 -> 0.4: updates never leave it. */
export function lineOf(version: string): string {
  const v = semver.parse(version);
  if (!v) return version;
  return v.major === 0 ? `0.${v.minor}` : String(v.major);
}
