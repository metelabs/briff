import { execFile } from "node:child_process";

import { parseReleases, type Releases } from "./routine";

const TIMEOUT_MS = 180_000;

/** npm's own error lines, without the pointers to log files on the runner. */
export function npmError(stderr: string): string {
  const lines = stderr
    .split("\n")
    .flatMap((line) => /^npm (?:error|ERR!) ?(.*)$/.exec(line.trim())?.[1]?.trim() ?? [])
    .filter((line) => line && !/complete log|^A complete|\.log$/i.test(line));
  return lines.slice(0, 3).join(" ").slice(0, 300) || "npm failed";
}

/** The runner's environment without this action's own secrets: npm needs a registry token at most. */
export function npmEnv(env: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const kept: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(env).filter(([key]) => !/^(INPUT_|ACTIONS_|GITHUB_TOKEN$|GH_TOKEN$)/i.test(key))
  );
  return kept as NodeJS.ProcessEnv;
}

/**
 * Lets npm update packages in the lockfile. Nothing is installed and no package's script runs.
 */
export async function npmUpdate(
  cwd: string,
  names: readonly string[],
  /** npm takes no release published after this. */
  before?: Date
): Promise<void> {
  await npm(cwd, [
    "update",
    ...names,
    "--package-lock-only",
    "--ignore-scripts",
    "--no-save",
    "--no-audit",
    "--no-fund",
    ...(before ? [`--before=${before.toISOString()}`] : []),
  ]);
}

/** The versions of a package, from the registry this project uses. */
export async function npmReleases(cwd: string, name: string): Promise<Releases | null> {
  return parseReleases(
    JSON.parse(await npm(cwd, ["view", name, "versions", "time", "dist-tags", "--json"]))
  );
}

function npm(cwd: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      process.platform === "win32" ? "npm.cmd" : "npm",
      args,
      { cwd, env: npmEnv(process.env), timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) =>
        err
          ? reject(new Error(err.killed ? "npm took too long" : npmError(stderr)))
          : resolve(stdout)
    );
  });
}
