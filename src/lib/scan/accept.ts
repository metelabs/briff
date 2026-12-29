import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { enqueueJob, type EnqueueResult } from "@/lib/jobs/queue";

import { scheduleScanFollowUps } from "./follow-up-jobs";
import { ingestScan, type RepoIngestResult } from "./ingest";
import type { ScanBody } from "./schema";

export interface AcceptedScan {
  repos: RepoIngestResult[];
  refreshJob: EnqueueResult;
  urgentPass: { id: string; runAfter: Date } | null;
}

/**
 * Everything after authentication for one scan upload, shared by POST /api/scan and the
 * GitHub App scan job: ingest, refresh-packages, the org's OSV check and its runtime urgent pass,
 * both once per scan session (`scanId`, `final` on the last upload; src/lib/scan/follow-up.ts).
 */
export async function acceptScan(
  db: PrismaClient,
  orgId: string,
  body: ScanBody,
  now: Date = new Date(),
  options: {
    skipRepoLimit?: boolean;
    /**
     * Every upload of an existing repo is a complete read (the GitHub App never replaces a
     * snapshot with a partial one). Only then may a package that is gone resolve an alert;
     * a briff-scan upload says it per repo (`complete`), as a lockfile can fail to parse.
     */
    completeSnapshots?: boolean;
  } = {}
): Promise<AcceptedScan> {
  const repos = await ingestScan(db, orgId, body, now, options);
  const refreshJob = await enqueueJob(db, "refresh-packages");
  const urgentPass = await scheduleScanFollowUps(db, orgId, body, now);
  return { repos, refreshJob, urgentPass };
}
