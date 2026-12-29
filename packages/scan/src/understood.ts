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
  const installed = Object.entries(table(lock.packages)).filter(([key]) =>
    key.includes("node_modules/")
  );
  return (
    installed.length > 0 &&
    installed.every(([, pkg]) => table(pkg).link === true || isRelease(table(pkg).version))
  );
}

function pnpm(content: string): boolean {
  const lock = table(parseYamlLock(content));
  const major = Number.parseFloat(String(lock.lockfileVersion));
  const keys = Object.keys(table(lock.packages));
  return (
    major >= 5 &&
    major < 10 &&
    keys.length > 0 &&
    keys.every((key) => parsePnpmPackageKey(key, major < 9) !== null)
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

const MANIFEST_LOCKS: Readonly<Record<string, readonly LockfileKind[]>> = {
  "package.json": ["npm", "pnpm", "yarn"],
  "composer.json": ["composer"],
};

/**
 * Whether a manifest declares packages while no lockfile next to it or above it says which are
 * installed (it was deleted, is not committed or has a format the scanner does not read).
 */
export function lacksLockfile(
  manifest: string,
  content: string,
  lockfiles: readonly { kind: LockfileKind; path: string }[]
): boolean {
  const kinds = MANIFEST_LOCKS[path.basename(manifest)];
  if (!kinds) return false;
  const covered = lockfiles.some(
    (lock) =>
      kinds.includes(lock.kind) &&
      !path.relative(path.dirname(lock.path), manifest).split(path.sep).includes("..")
  );
  if (covered) return false;
  if (path.basename(manifest) === "composer.json") {
    const { require, requireDev } = composerDeclared(content);
    return require.length + requireDev.length > 0;
  }
  try {
    const json = table(JSON.parse(content));
    return ["dependencies", "devDependencies", "optionalDependencies"].some(
      (section) => Object.keys(table(json[section])).length > 0
    );
  } catch {
    return true;
  }
}
