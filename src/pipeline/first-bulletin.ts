import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { scheduleJob } from "@/lib/jobs/queue";
import { firstBulletinKey } from "@/lib/scan/follow-up";
import type { JobContext, JobResult } from "@/worker/types";

import { nextBulletinAt } from "./home";
import { weekStartOf } from "./bulletin";
import { writeBulletins } from "./weekly";

// Someone who connects a repo on Tuesday should not wait until Monday to see what Briff does.
// The scan's collect run queues this once it matched the last week's items; the Monday edition
// then starts where this one ended.

/** The Monday run is this close: it writes the first edition itself. */
const MONDAY_IS_NEAR_MS = 4 * 3_600_000;

/** Whether the org is still to get its first edition: a stream wants one and none was written. */
async function isWaiting(db: PrismaClient, orgId: string): Promise<boolean> {
  const scoped = withOrg(db, orgId);
  const [bulletins, streams] = await Promise.all([
    scoped.bulletin.count({ where: { weekStart: { lt: weekStartOf(new Date()) } } }),
    scoped.bulletinStream.count({ where: { weeklyBulletin: true, repos: { some: {} } } }),
  ]);
  return bulletins === 0 && streams > 0;
}

/** Queues the org's first edition, once ever. */
export async function scheduleFirstBulletin(
  db: PrismaClient,
  orgId: string,
  now: Date
): Promise<void> {
  if (nextBulletinAt(now).getTime() - now.getTime() < MONDAY_IS_NEAR_MS) return;
  if ((await withOrg(db, orgId).bulletin.count()) > 0 || !(await isWaiting(db, orgId))) return;
  const dedupeKey = firstBulletinKey(orgId);
  const ran = await db.job.count({ where: { dedupeKey, status: { not: "pending" } } });
  if (ran > 0) return;
  await scheduleJob(db, "first-bulletin", { dedupeKey, runAfter: now, payload: { orgId } });
}

/** first-bulletin: this week's edition for one org; a retry only sends what is still unsent. */
export async function firstBulletin(ctx: JobContext): Promise<JobResult> {
  const payload = ctx.payload as { orgId?: unknown } | null;
  const orgId = payload?.orgId;
  if (typeof orgId !== "string") throw new Error("first-bulletin: payload needs an orgId");
  if (!(await isWaiting(ctx.db, orgId))) return { counts: { skipped: 1 } };
  return writeBulletins(ctx, orgId);
}
