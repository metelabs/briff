import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { scheduleJob } from "@/lib/jobs/queue";
import { log } from "@/lib/log";
import { scanSecurityScanKey } from "@/security/plan";

import { scanFollowUp, scanFollowUpKey, type ScanUploadFacts } from "./follow-up";

/**
 * Checks the org's stored versions against OSV at `runAfter` instead of with the next
 * scheduled run: after an upload, a stack edit or a stream change. One pending job per org, apart
 * from "Re-check now". Never throws: the scheduled run covers a lost one.
 */
export async function scheduleOrgSecurityScan(
  db: PrismaClient,
  orgId: string,
  runAfter: Date
): Promise<void> {
  try {
    await scheduleJob(db, "security-scan", {
      dedupeKey: scanSecurityScanKey(orgId),
      runAfter,
      payload: { orgId },
    });
  } catch (err) {
    log.error({ err, orgId }, "scan: scheduling the security scan failed");
  }
}

/** The jobs every completed upload gets: the org's OSV check and its runtime urgent pass. */
export async function scheduleScanFollowUps(
  db: PrismaClient,
  orgId: string,
  upload: ScanUploadFacts,
  now: Date
): Promise<{ id: string; runAfter: Date } | null> {
  const { runAfter } = scanFollowUp(upload, now);
  await scheduleOrgSecurityScan(db, orgId, runAfter);
  try {
    return await scheduleJob(db, "collect-sources", {
      dedupeKey: scanFollowUpKey(orgId),
      runAfter,
      payload: { due: true, rematchOrgId: orgId },
    });
  } catch (err) {
    log.error({ err, orgId }, "scan: scheduling the runtime urgent pass failed");
    return null;
  }
}
