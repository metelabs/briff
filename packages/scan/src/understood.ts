import path from "node:path";

import { composerDeclared } from "./composer-lock";
import type { LockfileKind } from "./discover";
import { isNonRegistryVersion } from "./package-name";
import { parsePnpmPackageKey } from "./pnpm-lock";
import { parseYamlLock } from "./yaml-lock";

type Table = Record<string, unknown>;

const table = (value: unknown): Table =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Table) : {};
const isRelease = (version: unknown) =>
  typeof version === "string" && version !== "" && !isNonRegistryVersion(version);

function npm(content: string): boolean {
  const lock = table(JSON.parse(content));
  // Version 1 names no root and mixes in git and file sources by version.
  if (lock.lockfileVersion !== 2 && lock.lockfileVersion !== 3) return false;
  const packages = table(lock.packages);
  // A link is the repo's own package, or a folder outside it whose version nobody knows.
  const isOwn = (target: unknown) =>
    typeof target === "string" && !target.startsWith("..") && target in packages;
  const installed = Object.entries(packages).filter(([key]) => key.includes("node_modules/"));
  return (
    installed.length > 0 &&
    installed.every(([, value]) => {
      const pkg = table(value);
      return pkg.link === true ? isOwn(pkg.resolved) : isRelease(pkg.version);
    })
  );
}

function pnpm(content: string): boolean {
  const lock = table(parseYamlLock(content));
  const major = Number.parseFloat(String(lock.lockfileVersion));
  const keys = Object.keys(table(lock.packages));
  const importers = lock.importers === undefined ? { ".": lock } : table(lock.importers);
  // `link:` to another importer is the repo's own package; any other source has no known version.
  const isPlaced = (dir: string, dependency: unknown) => {
    const version = typeof dependency === "string" ? dependency : table(dependency).version;
    if (typeof version !== "string") return false;
    return version.startsWith("link:")
      ? path.posix.join(dir, version.slice("link:".length)) in importers
      : isRelease(version);
  };
  return (
    major >= 5 &&
    major < 10 &&
    keys.length > 0 &&
    keys.every((key) => parsePnpmPackageKey(key, major < 9) !== null) &&
    Object.entries(importers).every(([dir, importer]) =>
      ["dependencies", "devDependencies", "optionalDependencies"].every((section) =>
        Object.values(table(table(importer)[section])).every((dep) => isPlaced(dir, dep))
      )
    )
  );
}

/** Every entry is a header at the margin with one version line below it. */
function yarn(content: string): boolean {
  const entries = content
    .split(/\r?\n(?=[^\s#])/)
    .filter((entry) => /^[^\s#]/.test(entry) && !entry.startsWith("__metadata:"));
  return (
    entries.length > 0 &&
    entries.every((entry) => {
      const [header, ...body] = entry.split(/\r?\n/);
      if (!/^"?(?:@[^@/]+\/)?[^@/]+@.+:$/.test(header)) return false;
      // The repo's own packages.
      if (/@workspace:/.test(header)) return true;
      if (/@(?:link|portal|file):/.test(header)) return false;
      const versions = body.flatMap((line) => /^ {2}version:? +"?([^"\s]+)"?\s*$/.exec(line) ?? []);
      return versions.length === 2 && isRelease(versions[1]);
    })
  );
}

function composer(content: string): boolean {
  const lock = table(JSON.parse(content));
  const lists = [lock.packages, lock["packages-dev"]];
  return (
    lists.every(Array.isArray) &&
    lists.flat().every((pkg) => {
      const { name, version } = table(pkg);
      return (
        typeof name === "string" && typeof version === "string" && !/^dev-|-dev$/i.test(version)
      );
    })
  );
}

const CHECKS: Partial<Record<LockfileKind, (content: string) => boolean>> = {
  npm,
  pnpm,
  yarn,
  composer,
  // A workflow lists no installed packages; what it uses is all there is.
  actions: () => true,
};

/**
 * Whether the lockfile lists everything that is installed and the scanner read every entry of
 * it, so a package it does not list is gone. The parsers skip what they cannot place, which is
 * right for finding advisories and wrong for proving a removal: a format counts only with a
 * check here.
 */
export function isUnderstood(kind: LockfileKind, content: string): boolean {
  try {
    return CHECKS[kind]?.(content) ?? false;
  } catch {
    return false;
  }
}

function isJson(content: string): boolean {
  try {
    JSON.parse(content);
    return true;
  } catch {
    return false;
  }
}

const JS_LOCKS: readonly LockfileKind[] = ["npm", "pnpm", "yarn"];

function declaredRanges(manifest: string): [string, unknown][] {
  const json = table(JSON.parse(manifest));
  return ["dependencies", "devDependencies", "optionalDependencies"].flatMap((section) =>
    Object.entries(table(json[section]))
  );
}

/** Whether a lockfile above a package.json lists the project in `dir` (relative) as its workspace. */
function coversWorkspace(
  kind: LockfileKind,
  lock: string,
  dir: string,
  declared: readonly [string, unknown][]
): boolean {
  if (kind === "npm") return dir in table(table(JSON.parse(lock)).packages);
  if (kind === "pnpm") return dir in table(table(parseYamlLock(lock)).importers);
  const headers = lock.split(/\r?\n/).filter((line) => /^[^\s#].*:$/.test(line));
  const specs = new Set(
    headers.flatMap((line) => line.slice(0, -1).split(/,\s*/)).map((s) => s.replace(/^"|"$/g, ""))
  );
  if (headers.includes("__metadata:"))
    return [...specs].some((spec) => spec.endsWith(`@workspace:${dir}`));
  // Yarn 1 does not name its workspaces, only what they ask for.
  return declared.every(([name, range]) => specs.has(`${name}@${String(range)}`));
}

/**
 * Whether a manifest declares packages while no lockfile says which are installed: none next to
 * it, and for a package.json none above it that lists it as a workspace (the lockfile was
 * deleted, is not committed or has a format the scanner does not read).
 */
export async function lacksLockfile(
  manifest: string,
  lockfiles: readonly { kind: LockfileKind; path: string }[],
  read: (file: string) => Promise<string>
): Promise<boolean> {
  const dir = path.dirname(manifest);
  const beside = (kinds: readonly LockfileKind[]) =>
    lockfiles.some((lock) => kinds.includes(lock.kind) && path.dirname(lock.path) === dir);
  const file = path.basename(manifest);
  if (file === "composer.json") {
    if (beside(["composer"])) return false;
    const content = await read(manifest);
    if (!isJson(content)) return true;
    const { require, requireDev } = composerDeclared(content);
    return require.length + requireDev.length > 0;
  }
  if (file !== "package.json" || beside(JS_LOCKS)) return false;
  try {
    const declared = declaredRanges(await read(manifest));
    if (declared.length === 0) return false;
    for (const lock of lockfiles) {
      const relative = path.relative(path.dirname(lock.path), dir).split(path.sep);
      if (!JS_LOCKS.includes(lock.kind) || relative.includes("..")) continue;
      if (coversWorkspace(lock.kind, await read(lock.path), relative.join("/"), declared))
        return false;
    }
  } catch {
    // Unreadable: nothing is known about it.
  }
  return true;
}
