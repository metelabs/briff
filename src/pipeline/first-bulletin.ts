import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { enqueueJobOnceIn } from "@/lib/jobs/queue";
import { firstBulletinKey } from "@/lib/scan/follow-up";
import type { JobContext, JobResult } from "@/worker/types";

import { QUIET_WEEK } from "./bulletin-model";
import { nextBulletinAt } from "./home";
import { weekStartOf } from "./bulletin";
import { triageItemsOf } from "./triage";
import { writeBulletins } from "./weekly";

// Someone who connects a repo on Tuesday should not wait until Monday to see what Briff does.
// The scan's collect run queues this once it matched the last week's items; the Monday edition
// then starts where this one ended.

/** The Monday run is this close: it writes the first edition itself. */
const MONDAY_IS_NEAR_MS = 4 * 3_600_000;

/** A quiet week's edition had nothing to show, so the first one with news is still to come. */
const WITH_NEWS = { model: { not: QUIET_WEEK } };

/** Whether the org is still to get its first edition: a stream wants one and none was written. */
async function isWaiting(db: PrismaClient, orgId: string): Promise<boolean> {
  const scoped = withOrg(db, orgId);
  const [bulletins, streams] = await Promise.all([
    scoped.bulletin.count({ where: { ...WITH_NEWS, weekStart: { lt: weekStartOf(new Date()) } } }),
    scoped.bulletinStream.count({ where: { weeklyBulletin: true, repos: { some: {} } } }),
  ]);
  return bulletins === 0 && streams > 0;
}

/** Queues the org's first edition, once, however many scan runs get here at once. */
export async function scheduleFirstBulletin(
  db: PrismaClient,
  orgId: string,
  now: Date
): Promise<void> {
  if (nextBulletinAt(now).getTime() - now.getTime() < MONDAY_IS_NEAR_MS) return;
  if (
    (await withOrg(db, orgId).bulletin.count({ where: WITH_NEWS })) > 0 ||
    !(await isWaiting(db, orgId))
  )
    return;
  const quietWeeks = await withOrg(db, orgId).bulletin.count({ where: { model: QUIET_WEEK } });
  await db.$transaction((tx) =>
    enqueueJobOnceIn(tx, "first-bulletin", {
      dedupeKey: firstBulletinKey(orgId, quietWeeks),
      runAfter: now,
      payload: { orgId },
    })
  );
}

/**
 * first-bulletin: this week's edition for one org; a retry only sends what is still unsent. It
 * triages first itself: an edition sees only triaged items, and the queued triage-items job may
 * still run in another worker or wait for a retry.
 */
export async function firstBulletin(ctx: JobContext): Promise<JobResult> {
  const payload = ctx.payload as { orgId?: unknown } | null;
  const orgId = payload?.orgId;
  if (typeof orgId !== "string") throw new Error("first-bulletin: payload needs an orgId");
  if (!(await isWaiting(ctx.db, orgId))) return { counts: { skipped: 1 } };
  // Held back past Monday by its scan, it would write and send that run's edition again.
  const started = (ctx.attempt ?? 1) === 1;
  if (started && (await withOrg(ctx.db, orgId).bulletin.count({ where: WITH_NEWS })) > 0) {
    return { counts: { skipped: 1 } };
  }
  const triage = await triageItemsOf(ctx, orgId);
  const failed = triage.counts?.batchErrors ?? 0;
  if (failed > 0 && (ctx.attempt ?? 1) < (ctx.maxAttempts ?? 1)) {
    throw new Error(`first-bulletin: ${failed} triage batches failed`);
  }
  const edition = await writeBulletins(ctx, orgId, await afterTriage(ctx.db, orgId));
  return {
    counts: { ...edition.counts, triaged: triage.counts?.triaged ?? 0 },
    tokens: mergeTokens(triage.tokens, edition.tokens),
  };
}

/**
 * An edition covers what was triaged before its end. The rows written a moment ago can carry this very
 * millisecond, or a later one from the database's clock.
 */
async function afterTriage(db: PrismaClient, orgId: string): Promise<Date> {
  const latest = await db.itemTriage.findFirst({
    where: { item: { matches: { some: { orgId } } } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return new Date(Math.max(Date.now(), (latest?.createdAt.getTime() ?? 0) + 1));
}

function mergeTokens(...parts: JobResult["tokens"][]): Record<string, number | boolean> {
  const merged: Record<string, number | boolean> = {};
  for (const [key, value] of parts.flatMap((p) => Object.entries(p ?? {}))) {
    const have = merged[key];
    merged[key] =
      typeof value === "number"
        ? value + (typeof have === "number" ? have : 0)
        : value || have === true;
  }
  return merged;
}
