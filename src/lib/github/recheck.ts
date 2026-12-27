import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { orgSecurityScanKey, scanSecurityScanKey } from "@/security/plan";

import { githubScanKeyPrefix } from "./scan-job";

// "Re-check now" on Alerts: which installations it rescans, and whether its scans are done.

export async function activeInstallationIds(db: PrismaClient, orgId: string): Promise<string[]> {
  const rows = await withOrg(db, orgId).githubInstallation.findMany({
    where: { suspendedAt: null },
    select: { installationId: true },
  });
  return rows.map((r) => r.installationId);
}

/**
 * Whether any scan of the installations is queued or running: the full scan a re-check
 * queues and the per-repo follow-ups it leaves for rate-limited or failed repos.
 */
export async function githubScanInFlight(
  db: PrismaClient,
  installationIds: readonly string[]
): Promise<boolean> {
  if (installationIds.length === 0) return false;
  // Job is a global table; the keys come from the org's own installations.
  const job = await db.job.findFirst({
    where: {
      type: "github-scan",
      status: { in: ["pending", "running"] },
      OR: installationIds.map((installationId) => ({
        dedupeKey: { startsWith: githubScanKeyPrefix(installationId) },
      })),
    },
    select: { id: true },
  });
  return job !== null;
}

/**
 * Whether the org's "Re-check now" security-scan is queued or running, or the one its GitHub scan
 * queued with the versions it uploaded. A scan still held for an unfinished upload does not count.
 */
export async function orgSecurityScanInFlight(db: PrismaClient, orgId: string): Promise<boolean> {
  // Job is a global table; the key is the org's own.
  const job = await db.job.findFirst({
    where: {
      type: "security-scan",
      OR: [
        { dedupeKey: orgSecurityScanKey(orgId), status: { in: ["pending", "running"] } },
        { dedupeKey: scanSecurityScanKey(orgId), status: "running" },
        {
          dedupeKey: scanSecurityScanKey(orgId),
          status: "pending",
          // A tried job waits for its retry, an untried one with a later start for its upload.
          OR: [{ runAfter: { lte: new Date() } }, { attempts: { gt: 0 } }],
        },
      ],
    },
    select: { id: true },
  });
  return job !== null;
}

/** "Checking…" lasts until both halves of a re-check are done. */
export async function recheckInFlight(
  db: PrismaClient,
  orgId: string,
  installationIds: readonly string[]
): Promise<boolean> {
  const [github, security] = await Promise.all([
    githubScanInFlight(db, installationIds),
    orgSecurityScanInFlight(db, orgId),
  ]);
  return github || security;
}
