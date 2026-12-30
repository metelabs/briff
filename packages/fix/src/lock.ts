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
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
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

export const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"] as const;
export type Section = (typeof SECTIONS)[number];
const INSTALLED_SECTIONS = ["dependencies", "optionalDependencies", "peerDependencies"] as const;

export interface Dependent {
  path: string;
  /** Null for a package.json of this project; else the folder of the package that asks. */
  folder: string | null;
  section: Section | "peerDependencies";
  spec: string;
}

/** The packages whose requirement led to the install at `target`. */
export function dependentsOf(lock: Lock, target: string): Dependent[] {
  const wanted = folderOf(target);
  if (!wanted) return [];
  return Object.entries(lock.packages).flatMap(([path, entry]) => {
    const folder = folderOf(path);
    const sections = folder === null ? SECTIONS : INSTALLED_SECTIONS;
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

export interface PeerConflict {
  /** Where the package that asks is installed. */
  path: string;
  /** The package that asks, and what it asks for. */
  name: string;
  peer: string;
  spec: string;
}

/**
 * Installed packages without a peer they need, or next to a version they do not work with. Without `legacy-peer-deps`
 * npm sees to this itself; with it, an optional peer is not worth losing a security fix for.
 */
export function peerConflicts(lock: Lock): PeerConflict[] {
  return Object.entries(lock.packages).flatMap(([path, entry]) => {
    const folder = folderOf(path);
    if (!folder) return [];
    return Object.entries(entry.peerDependencies ?? {}).flatMap(([peer, spec]) => {
      if (entry.peerDependenciesMeta?.[peer]?.optional) return [];
      const at = resolveFrom(lock, path, peer);
      const version = at ? lock.packages[at].version : undefined;
      return semver.validRange(spec) && !(version && semver.satisfies(version, spec))
        ? [{ path, name: entry.name ?? folder, peer, spec }]
        : [];
    });
  });
}

/** The release line of every package the project's own package.json files name, per file. */
export function directLines(lock: Lock): Map<string, { name: string; line: string }> {
  const lines = new Map<string, { name: string; line: string }>();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (folderOf(path) !== null) continue;
    for (const name of SECTIONS.flatMap((s) => Object.keys(entry[s] ?? {}))) {
      const at = resolveFrom(lock, path, name);
      const version = at ? lock.packages[at].version : undefined;
      if (version) lines.set(`${path}\0${name}`, { name, line: lineOf(version) });
    }
  }
  return lines;
}
