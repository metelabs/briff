// Which directories the scanner enters. On its own, without a parser: the briff-fix action
// (packages/fix) follows the same rule.

/** Directory levels the walk descends below the root (`discoverRepos` default). */
export const MAX_DEPTH = 6;

/** Directories never entered (besides dot-directories). */
export const SKIP_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  "vendor",
  "target",
  "Pods",
  "DerivedData",
  "deps",
  "_build",
  // Python virtualenvs and installed packages: their files describe what pip installed, not
  // what the project declares (`.venv` is already a dot-directory).
  "venv",
  "site-packages",
  "__pypackages__",
  // Test data: lockfiles, Dockerfiles and version files there describe nothing that runs.
  "__fixtures__",
  "fixtures",
  "testdata",
  "__mocks__",
]);

/** Whether a file with these directories above it is one the scanner reaches. */
export function isReached(dirs: readonly string[], maxDepth = MAX_DEPTH): boolean {
  return (
    dirs.length <= maxDepth &&
    dirs.every((dir) => dir.length > 0 && !dir.startsWith(".") && !SKIP_DIRS.has(dir))
  );
}
