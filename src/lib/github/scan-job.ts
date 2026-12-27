import { createHash } from "node:crypto";

import { z } from "zod";

// The github-scan job's payload and keys. Apart from the handler (scan.ts) because the web app
// queues these jobs and must not bundle the handler, whose parse thread exists only next to the
// worker's build.

/** Repos one job payload may name; longer follow-ups are split. */
export const MAX_PAYLOAD_REPOS = 1000;

export const githubScanPayloadSchema = z.object({
  installationId: z.string().min(1).max(32),
  /** Full names (`owner/repo`); absent = every repo of the installation. */
  repos: z.array(z.string().min(3).max(200)).max(MAX_PAYLOAD_REPOS).optional(),
  /** Rescan even when the default-branch head did not move (setup, repos added). */
  force: z.boolean().optional(),
  /** Follow-up of a scan whose repos failed: how many times already (gives up at MAX_RETRIES). */
  retry: z.number().int().min(0).max(10).optional(),
});
export type GithubScanPayload = z.infer<typeof githubScanPayloadSchema>;

/** Every scan key of an installation starts with this. */
export function githubScanKeyPrefix(installationId: string): string {
  return `github-scan:${installationId}:`;
}

/** One pending scan per installation and repo set. */
export function githubScanKey(payload: GithubScanPayload): string {
  const repos = payload.repos
    ? createHash("sha256")
        .update([...payload.repos].sort().join("\n"))
        .digest("hex")
    : "*";
  // A forced scan keeps its own key: deduped into a pending ordinary scan it would lose `force`.
  return `${githubScanKeyPrefix(payload.installationId)}${repos}${payload.force ? ":force" : ""}`;
}
