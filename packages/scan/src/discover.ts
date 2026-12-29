import { isReached, MAX_DEPTH, SKIP_DIRS } from "./dirs";
import { parseHexLock } from "./hex-lock";
import { parseSwiftResolved } from "./swift-resolved";
import type { Dirent } from "node:fs";
import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

import { mergeActionMetadata, parseActions } from "./actions";

import { composerDeclared, parseComposerLock } from "./composer-lock";
import { parsePubLock } from "./pub-lock";
import { parseNugetFiles } from "./nuget";
import { parseMavenFiles } from "./maven";
import { parseCargoLock } from "./cargo-lock";
import { parseRubyLock } from "./ruby-lock";
import { parseGoMod } from "./go-mod";
import { parseNpmLock } from "./npm-lock";
import { parsePnpmLock } from "./pnpm-lock";
import {
  admits,
  parsePipfileLock,
  parsePoetryLock,
  parseRequirements,
  parseUvLock,
  pipfileDeclared,
  pyprojectDeclared,
} from "./python-lock";
import { parseRuntimeFile, runtimeFileKind, type RuntimeFileKind } from "./runtimes";
import { mergeDeclarations } from "./ecosystems";
import type { DetectedRuntime, LockedDependency } from "./types";
import { parseYarnLock } from "./yarn-lock";

export type LockfileKind =
  | "npm"
  | "pnpm"
  | "yarn"
  | "composer"
  | "poetry"
  | "uv"
  | "pipenv"
  | "requirements"
  | "gomod"
  | "actions"
  | "bundler"
  | "cargo"
  | "maven"
  | "nuget"
  | "pub"
  | "swift"
  | "hex";

/** Reads a file's text; the CLI reads the disk, the GitHub App reads fetched blobs. */
export type ReadText = (filePath: string) => Promise<string>;

export const readDisk: ReadText = (filePath) => readFile(filePath, "utf8");

export const LOCKFILES: Readonly<Record<string, LockfileKind>> = {
  "package-lock.json": "npm",
  "npm-shrinkwrap.json": "npm",
  "pnpm-lock.yaml": "pnpm",
  "yarn.lock": "yarn",
  "composer.lock": "composer",
  "poetry.lock": "poetry",
  "uv.lock": "uv",
  "Pipfile.lock": "pipenv",
  "requirements.txt": "requirements",
  "go.mod": "gomod",
  "Gemfile.lock": "bundler",
  "Cargo.lock": "cargo",
  "mix.lock": "hex",
  "mix.exs": "hex",
  "Package.resolved": "swift",
  "Package.swift": "swift",
  "pubspec.lock": "pub",
  "pubspec.yaml": "pub",
  "packages.lock.json": "nuget",
  "Directory.Packages.props": "nuget",
  "pom.xml": "maven",
  "build.gradle": "maven",
  "build.gradle.kts": "maven",
  "gradle.lockfile": "maven",
  "libs.versions.toml": "maven",
};

// `requirements-dev.txt`, `requirements_prod.txt`: the common split of requirements.txt.
const REQUIREMENTS_VARIANT = /^requirements[-_][\w.-]+\.txt$/;

/** The lockfile kind of a file name (LOCKFILES, plus requirements-<x>.txt variants); null otherwise. */
export function lockfileKind(fileName: string): LockfileKind | null {
  return (
    LOCKFILES[fileName] ??
    (fileName.endsWith(".csproj")
      ? "nuget"
      : REQUIREMENTS_VARIANT.test(fileName)
        ? "requirements"
        : null)
  );
}

/** A lockfile, or a manifest whose lockfile may be missing. */
const holdsPackages = (name: string): boolean =>
  lockfileKind(name) !== null ||
  UNREAD_LOCKFILE.test(name) ||
  name === "package.json" ||
  name === "composer.json";

/** Lockfiles of the npm ecosystem the scanner has no parser for. */
const UNREAD_LOCKFILE = /^(?:bun\.lockb?|deno\.lock)$/;

export { SKIP_DIRS };

export interface DiscoverOptions {
  maxDepth?: number;
  includeWorktrees?: boolean;
  /** Count `maxDepth` from each git repo found, not from the root they share. */
  depthPerRepo?: boolean;
  /** A directory that is there but could not be listed. */
  onUnreadableDir?: (dir: string) => void;
  /**
   * A directory with packages that are not read, for their format or for lying below `maxDepth`,
   * or one that was not looked into because there were too many (MAX_BELOW).
   */
  onUnread?: (dir: string) => void;
}

export interface DiscoveredLockfile {
  kind: LockfileKind;
  path: string;
}

export interface DiscoveredRuntimeFile {
  kind: RuntimeFileKind;
  path: string;
}

export interface DiscoveredRepo {
  /** Path relative to the scan root; doubles as the repo name. */
  name: string;
  absPath: string;
  lockfiles: DiscoveredLockfile[];
  runtimeFiles: DiscoveredRuntimeFile[];
}

type GitMarker = "repo" | "worktree" | null;

async function gitMarker(dir: string): Promise<GitMarker> {
  const gitPath = path.join(dir, ".git");
  try {
    const info = await stat(gitPath);
    if (info.isDirectory()) return "repo";
    const content = await readFile(gitPath, "utf8");
    // Linked worktrees duplicate another checkout; submodules are real repos.
    return /gitdir:.*[/\\]worktrees[/\\]/.test(content) ? "worktree" : "repo";
  } catch {
    return null;
  }
}

/** Whether a link, which the walk never follows, may lead to packages it does not see otherwise. */
async function linksPackages(dir: string, entry: Dirent, owner: string): Promise<boolean> {
  if (!entry.isSymbolicLink() || entry.name.startsWith(".") || SKIP_DIRS.has(entry.name))
    return false;
  if (holdsPackages(entry.name)) return true;
  try {
    const target = await realpath(path.join(dir, entry.name));
    if (!(await stat(target)).isDirectory()) return false;
    const inRepo = path.relative(await realpath(owner), target);
    // "" is the repo itself; ".." and directories the walk never enters are not reached.
    return inRepo !== "" && !isReached(inRepo.split(path.sep), Infinity);
  } catch {
    // A dangling link leads nowhere.
    return false;
  }
}

/** Directories per repo below the depth limit whose names are looked at, so the limit still bounds the walk. */
export const MAX_BELOW = 2_000;

const enterable = (entries: readonly Dirent[]): string[] =>
  entries
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !SKIP_DIRS.has(e.name))
    .map((e) => e.name);

/**
 * Walks `root` for lockfiles and runtime files (version files, manifests,
 * Dockerfiles, compose files) and groups them by the nearest enclosing git repo.
 */
export async function discoverRepos(
  root: string,
  options: DiscoverOptions = {}
): Promise<DiscoveredRepo[]> {
  const maxDepth = options.maxDepth ?? MAX_DEPTH;
  const repos = new Map<string, DiscoveredRepo>();

  // Only names are looked at: whether the limit left out a lockfile of the repo above it.
  const below = new Map<string, number>();
  const lookBelow = async (dir: string, owner: string): Promise<void> => {
    const seen = (below.get(owner) ?? 0) + 1;
    below.set(owner, seen);
    if (seen > MAX_BELOW) return options.onUnread?.(dir);
    if (options.depthPerRepo && (await gitMarker(dir))) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      options.onUnreadableDir?.(dir);
      return;
    }
    for (const entry of entries) {
      if ((entry.isFile() && holdsPackages(entry.name)) || (await linksPackages(dir, entry, owner)))
        return options.onUnread?.(dir);
    }
    for (const sub of enterable(entries)) await lookBelow(path.join(dir, sub), owner);
  };

  const visit = async (dir: string, level: number, repoRoot: string | null): Promise<void> => {
    const marker = await gitMarker(dir);
    if (marker === "worktree" && !options.includeWorktrees) return;
    const currentRepo = marker ? dir : repoRoot;
    const depth = marker && options.depthPerRepo ? 0 : level;

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      options.onUnreadableDir?.(dir);
      return;
    }

    // Workflows are the sole dot-directory exception; never walk arbitrary .github files.
    const repoFor = (): DiscoveredRepo => {
      const owner = currentRepo ?? dir;
      const name = path.relative(root, owner) || path.basename(owner);
      const repo = repos.get(owner) ?? { name, absPath: owner, lockfiles: [], runtimeFiles: [] };
      repos.set(owner, repo);
      return repo;
    };

    if (currentRepo === dir || dir === root) {
      const workflowDir = path.join(dir, ".github/workflows");
      try {
        const githubStat = await lstat(path.join(dir, ".github"));
        const workflowStat = await lstat(workflowDir);
        if (githubStat.isDirectory() && workflowStat.isDirectory()) {
          const workflows = await readdir(workflowDir, { withFileTypes: true });
          for (const file of workflows) {
            if (file.isFile() && /\.ya?ml$/.test(file.name))
              repoFor().lockfiles.push({
                kind: "actions",
                path: path.join(workflowDir, file.name),
              });
          }
        }
      } catch (err) {
        // A repository need not have workflows.
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") options.onUnreadableDir?.(dir);
      }
    }
    for (const entry of entries) {
      if (options.onUnread && (await linksPackages(dir, entry, currentRepo ?? root)))
        options.onUnread(dir);
      if (!entry.isFile()) continue;
      if (UNREAD_LOCKFILE.test(entry.name)) options.onUnread?.(dir);
      const lockKind = lockfileKind(entry.name);
      if (lockKind) repoFor().lockfiles.push({ kind: lockKind, path: path.join(dir, entry.name) });
      const runtimeKind = runtimeFileKind(entry.name);
      if (runtimeKind) {
        repoFor().runtimeFiles.push({ kind: runtimeKind, path: path.join(dir, entry.name) });
      }
    }

    if (depth >= maxDepth) {
      if (options.onUnread)
        for (const sub of enterable(entries))
          await lookBelow(path.join(dir, sub), currentRepo ?? root);
      return;
    }
    for (const sub of enterable(entries)) {
      await visit(path.join(dir, sub), depth + 1, currentRepo);
    }
  };

  await visit(root, 0, null);
  return [...repos.values()].sort((a, b) => a.name.localeCompare(b.name));
}

interface PackageManifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

async function readDeclaredRanges(dir: string, read: ReadText): Promise<Record<string, string>> {
  try {
    const manifest = JSON.parse(await read(path.join(dir, "package.json"))) as PackageManifest;
    return {
      ...manifest.optionalDependencies,
      ...manifest.devDependencies,
      ...manifest.dependencies,
    };
  } catch {
    return {};
  }
}

async function readOptional(filePath: string, read: ReadText): Promise<string | null> {
  try {
    return await read(filePath);
  } catch {
    return null;
  }
}

/**
 * Reads INSTALLED versions from a lockfile; direct deps come from the sibling manifest
 * (package.json, composer.json).
 */
export async function readLockfile(
  lockfile: DiscoveredLockfile,
  read: ReadText = readDisk,
  manifestPaths: readonly string[] = [],
  manifestRoot = path.dirname(lockfile.path),
  warn: (message: string) => void = () => {}
): Promise<LockedDependency[]> {
  const content =
    lockfile.kind === "maven" || lockfile.kind === "nuget" ? "" : await read(lockfile.path);
  const dir = path.dirname(lockfile.path);
  switch (lockfile.kind) {
    case "hex": {
      if (path.basename(lockfile.path) === "mix.exs") return [];
      const manifests: Record<string, string> = {};
      for (const file of new Set([path.join(dir, "mix.exs"), ...manifestPaths])) {
        if (path.basename(file) !== "mix.exs") continue;
        const value = await readOptional(file, read);
        if (value !== null)
          manifests[path.relative(manifestRoot, file).split(path.sep).join("/")] = value;
      }
      return parseHexLock(
        content,
        manifests,
        path.relative(manifestRoot, path.join(dir, "mix.exs")).split(path.sep).join("/")
      );
    }
    case "swift": {
      if (path.basename(lockfile.path) === "Package.swift") return [];
      const candidates = [...new Set([path.join(dir, "Package.swift"), ...manifestPaths])]
        .filter(
          (file) =>
            path.basename(file) === "Package.swift" &&
            !path.relative(path.dirname(file), dir).split(path.sep).includes("..")
        )
        .sort((a, b) => b.length - a.length);
      let manifest: string | null = null;
      let project = path
        .relative(manifestRoot, path.join(dir, "Package.swift"))
        .split(path.sep)
        .join("/");
      for (const file of candidates) {
        manifest = await readOptional(file, read);
        if (manifest !== null) {
          project = path.relative(manifestRoot, file).split(path.sep).join("/");
          break;
        }
      }
      return parseSwiftResolved(content, manifest, project);
    }
    case "pub": {
      const lock =
        path.basename(lockfile.path) === "pubspec.lock"
          ? content
          : await readOptional(path.join(dir, "pubspec.lock"), read);
      if (path.basename(lockfile.path) === "pubspec.yaml" && lock !== null) return [];
      const manifests: Record<string, string> = {};
      for (const file of manifestPaths) {
        if (path.basename(file) !== "pubspec.yaml") continue;
        const relative = path.relative(dir, file);
        if (relative.split(path.sep).includes("..")) continue;
        const value = await read(file);
        manifests[path.relative(manifestRoot, file).split(path.sep).join("/")] = value;
      }
      return parsePubLock(
        lock,
        path.basename(lockfile.path) === "pubspec.yaml"
          ? content
          : await readOptional(path.join(dir, "pubspec.yaml"), read),
        path.relative(manifestRoot, path.join(dir, "pubspec.yaml")).split(path.sep).join("/"),
        manifests
      );
    }
    case "actions":
      return parseActions(
        content,
        path
          .relative(path.dirname(path.dirname(dir)), lockfile.path)
          .split(path.sep)
          .join("/")
      ).map((row) => ({
        name: row.name,
        version: row.version,
        direct: true,
        ecosystem: "GitHub Actions",
        ...(row.constraint ? { constraint: true } : {}),
        metadata: row.metadata,
      }));
    case "composer":
      return parseComposerLock(
        content,
        composerDeclared(await readOptional(path.join(dir, "composer.json"), read))
      );
    case "poetry":
      return parsePoetryLock(
        content,
        pyprojectDeclared(await readOptional(path.join(dir, "pyproject.toml"), read))
      );
    case "uv":
      return parseUvLock(
        content,
        pyprojectDeclared(await readOptional(path.join(dir, "pyproject.toml"), read))
      );
    case "pipenv":
      return parsePipfileLock(
        content,
        pipfileDeclared(await readOptional(path.join(dir, "Pipfile"), read))
      );
    case "requirements":
      return parseRequirements(content);
    case "gomod":
      return parseGoMod(content);
    case "bundler":
      return parseRubyLock(content, await readOptional(path.join(dir, "Gemfile"), read));
    case "nuget": {
      const files: Record<string, string> = {};
      for (const file of new Set([lockfile.path, ...manifestPaths])) {
        if (lockfileKind(path.basename(file)) !== "nuget") continue;
        const content = await readOptional(file, read);
        if (content !== null)
          files[path.relative(manifestRoot, file).split(path.sep).join("/")] = content;
        else warn(`skip ${path.relative(manifestRoot, file)}: unable to read NuGet manifest`);
      }
      return parseNugetFiles(files, warn);
    }
    case "maven": {
      const files: Record<string, string> = {};
      for (const file of new Set([lockfile.path, ...manifestPaths])) {
        if (lockfileKind(path.basename(file)) !== "maven") continue;
        const text = await readOptional(file, read);
        if (text !== null)
          files[path.relative(manifestRoot, file).split(path.sep).join("/")] = text;
        else warn(`skip ${path.relative(manifestRoot, file)}: unable to read Java manifest`);
      }
      return parseMavenFiles(files, warn);
    }
    case "cargo": {
      const manifests: Record<string, string> = {};
      for (const file of new Set([path.join(dir, "Cargo.toml"), ...manifestPaths])) {
        const relative = path.relative(dir, file);
        if (relative.startsWith("..") || path.basename(file) !== "Cargo.toml") continue;
        const text = await readOptional(file, read);
        if (text !== null) manifests[relative.split(path.sep).join("/")] = text;
      }
      return parseCargoLock(content, manifests);
    }
  }
  const ranges = await readDeclaredRanges(dir, read);
  switch (lockfile.kind) {
    case "npm":
      return parseNpmLock(content, Object.keys(ranges));
    case "pnpm":
      return parsePnpmLock(content);
    case "yarn":
      return parseYarnLock(content, ranges);
  }
}

/**
 * Union of all lockfiles in a repo; a version that is direct anywhere stays direct. A
 * version a lockfile pins wins its manager over a requirements file listing the same one
 * (`poetry export` output next to poetry.lock is still a Poetry project), and an unresolved
 * requirement is dropped when another file pins the package.
 */
export function mergeDependencies(lists: LockedDependency[][]): LockedDependency[] {
  const merged = new Map<string, LockedDependency>();
  for (const list of lists) {
    for (const dep of list) {
      const id = `${dep.ecosystem ?? "npm"}\0${dep.name}@${dep.version}`;
      const prev = merged.get(id);
      if (!prev) {
        merged.set(id, { ...dep });
        continue;
      }
      if (!dep.unresolved) delete prev.unresolved;
      if (dep.ecosystem === "GitHub Actions")
        prev.metadata = mergeActionMetadata(prev.metadata, dep.metadata);
      const directProjects = ["NuGet", "Pub", "SwiftURL", "Hex"].includes(dep.ecosystem ?? "")
        ? prev.direct && !dep.direct
          ? prev.project
          : !prev.direct && dep.direct
            ? dep.project
            : [...new Set([prev.project, dep.project].flatMap((p) => p?.split(",") ?? []))].join(
                ","
              )
        : undefined;
      // Development-only while no file declares it for production.
      // A Python lockfile's declaration (group, extra, dev) wins over a requirements export of
      // the same pin, which knows none of them.
      const lockfile = (d: LockedDependency) => d.manager !== undefined && d.manager !== "pip";
      const authority =
        lockfile(prev) && dep.manager === "pip"
          ? prev
          : lockfile(dep) && prev.manager === "pip"
            ? dep
            : null;
      // Otherwise every section either row declares is kept.
      const union = authority ? null : mergeDeclarations(prev, dep);
      const dev = authority ? authority.dev === true : union?.dev === true;
      const group = authority ? authority.group : union?.group;
      // An export lists every pin as direct; the lockfile knows which ones the project declares.
      prev.direct = authority ? authority.direct : prev.direct || dep.direct;
      if (dev) prev.dev = true;
      else delete prev.dev;
      if (group) prev.group = group;
      else delete prev.group;
      // The declaration's shape and owner follow the same authority.
      const requirement = authority ? authority.requirement : (prev.requirement ?? dep.requirement);
      const project = ["NuGet", "Pub", "SwiftURL", "Hex"].includes(dep.ecosystem ?? "")
        ? directProjects
        : dep.ecosystem === "Maven"
          ? [...new Set([prev.project, dep.project].flatMap((p) => p?.split(",") ?? []))].join(",")
          : authority
            ? authority.project
            : (prev.project ?? dep.project);
      if (requirement) prev.requirement = requirement;
      else delete prev.requirement;
      if (project) prev.project = project;
      else delete prev.project;
      if (prev.manager === "pip" && dep.manager && dep.manager !== "pip")
        prev.manager = dep.manager;
    }
  }
  // A requirement says nothing more once another file of the repo pins the package; the
  // repo's direct flag still counts.
  const pinned = new Map<string, LockedDependency[]>();
  for (const dep of merged.values()) {
    if (dep.unresolved) continue;
    const key = `${dep.ecosystem ?? "npm"}\0${dep.name}`;
    pinned.set(key, [...(pinned.get(key) ?? []), dep]);
  }
  for (const [id, dep] of merged) {
    const installs = dep.unresolved ? pinned.get(`${dep.ecosystem ?? "npm"}\0${dep.name}`) : null;
    if (!installs) continue;
    if (dep.direct) for (const install of admittedBy(dep.version, installs)) install.direct = true;
    merged.delete(id);
  }
  return [...merged.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      a.version.localeCompare(b.version) ||
      (a.ecosystem ?? "npm").localeCompare(b.ecosystem ?? "npm")
  );
}

/**
 * The pinned installs a requirement as written (`>=1,<2`) covers; an unreadable one covers
 * a lone install only, since it cannot tell several copies apart.
 */
function admittedBy(requirement: string, installs: LockedDependency[]): LockedDependency[] {
  const verdicts = installs.map((install) => admits(requirement, install.version));
  return installs.filter(
    (_, i) => verdicts[i] === true || (verdicts[i] === null && installs.length === 1)
  );
}

/** Runtimes one file declares; sources are relative to the repo root (`docker/php/Dockerfile`). */
export async function readRuntimeFile(
  file: DiscoveredRuntimeFile,
  repoAbsPath: string,
  read: ReadText = readDisk
): Promise<DetectedRuntime[]> {
  const content = await read(file.path);
  const source = path.relative(repoAbsPath, file.path).split(path.sep).join("/");
  return parseRuntimeFile(file.kind, content, source);
}
