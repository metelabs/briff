import "server-only";

import { randomUUID } from "node:crypto";

import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { queueMemberMail, retryTime, type MemberMailRetry } from "@/lib/email/member-mail";
import { getEnv } from "@/lib/env";
import { enqueueJobOnceIn, type JobWriter } from "@/lib/jobs/queue";
import type { Logger } from "@/lib/log";
import { loadOrgLimits } from "@/lib/org-limits";
import { safeFetch, SsrfBlockedError } from "@/lib/rss/safe-fetch";
import { sha256Hex } from "@/lib/crypto";
import { loadBulletinView } from "@/pipeline/bulletin-view";
import { isExploited, severityLabel, severityRank } from "@/security/plan";
import type { JobContext, JobResult } from "@/worker/types";

import {
  buildRequest,
  type DeliveryEvent,
  type DeliveryItem,
  type DeliveryTargetKind,
  testEvent,
} from "./format";
import {
  DeliveryTargetError,
  notOnPlanMessage,
  recordDeliveryResult,
  targetsAllowed,
  openSecret,
  openUrl,
} from "./store";

// After a bulletin is delivered and after a same-day alert email, one `deliver-target` job per
// matching target, enqueued once per (target, bulletin | alert batch) ever. The job posts
// through safeFetch (SSRF guard, pinned DNS), 10 s timeout; 3 retries with the queue's backoff. Jobs are written in the same transaction as the delivery state they belong to.

export const DELIVERY_TIMEOUT_MS = 10_000;
export const DELIVERY_MAX_ATTEMPTS = 4;
const RESPONSE_MAX_BYTES = 16_000;

export interface PostResponse {
  status: number;
  body: string;
}

export type PostFn = (
  url: string,
  init: { body: string; headers: Record<string, string>; timeoutMs: number }
) => Promise<PostResponse>;

export const safePost: PostFn = async (url, init) => {
  const res = await safeFetch(url, {
    method: "POST",
    body: init.body,
    headers: init.headers,
    timeoutMs: init.timeoutMs,
    maxBytes: RESPONSE_MAX_BYTES,
    retries: 0,
  });
  return { status: res.status, body: res.body };
};

export type SendResult =
  { ok: true; status: number } | { ok: false; error: string; retry: boolean };

/** sendToTarget for a stored row: opens its address and signing key first. */
async function sendToStored(
  orgId: string,
  target: { kind: DeliveryTargetKind; url: string; secret: string | null },
  event: DeliveryEvent,
  deliveryId: string,
  post: PostFn
): Promise<SendResult> {
  const url = openUrl(orgId, target.url);
  const key = openSecret(orgId, target.secret);
  // Never post unsigned because the key is gone: the receiver would refuse it, or worse, not check.
  if (url === null || !key.ok) {
    return {
      ok: false,
      error:
        "The stored address can no longer be read (the server's secret changed). Remove this integration and add it again.",
      retry: false,
    };
  }
  return sendToTarget({ kind: target.kind, url, secret: key.secret }, event, deliveryId, post);
}

/** One POST to a target. Never throws: refused hosts and 4xx are final, the rest retryable. */
export async function sendToTarget(
  target: { kind: DeliveryTargetKind; url: string; secret: string | null },
  event: DeliveryEvent,
  deliveryId: string,
  post: PostFn = safePost
): Promise<SendResult> {
  const req = buildRequest(target, event, deliveryId);
  try {
    const res = await post(target.url, { ...req, timeoutMs: DELIVERY_TIMEOUT_MS });
    if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
    const snippet = res.body.replace(/\s+/g, " ").trim().slice(0, 120);
    const error = `HTTP ${res.status}${snippet ? `: ${snippet}` : ""}`;
    const retry = res.status === 408 || res.status === 429 || res.status >= 500;
    return { ok: false, error, retry };
  } catch (err) {
    if (err instanceof SsrfBlockedError) {
      if (err.reason === "dns_failed") {
        return { ok: false, error: "Could not resolve the host name.", retry: true };
      }
      return {
        ok: false,
        error: "Refused: the URL points to a private or internal address.",
        retry: false,
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: /timeout/i.test(message)
        ? "No answer within 10 seconds."
        : `Could not connect: ${message}`,
      retry: true,
    };
  }
}

function baseUrl(): string {
  return getEnv().BETTER_AUTH_URL.replace(/\/$/, "");
}

async function orgRef(db: PrismaClient, orgId: string): Promise<{ id: string; name: string }> {
  return db.org.findUniqueOrThrow({ where: { id: orgId }, select: { id: true, name: true } });
}

/** The first paragraph of the bulletin summary. */
function firstParagraph(text: string): string {
  return text.split(/\n{2,}/)[0]?.trim() ?? "";
}

export async function bulletinEvent(
  db: PrismaClient,
  orgId: string,
  bulletinId: string
): Promise<DeliveryEvent | null> {
  const view = await loadBulletinView(db, orgId, bulletinId);
  if (!view || view.preview) return null;
  const base = baseUrl();
  const items: DeliveryItem[] = [
    ...view.act.map((i) => ({
      title: i.headline || i.title,
      detail: i.action || null,
      url: i.url,
      severity: null,
      repos: i.affectedRepos,
    })),
    ...view.know.map((i) => ({
      title: i.headline || i.title,
      detail: null,
      url: i.url,
      severity: null,
      repos: i.affectedRepos,
    })),
    ...view.alerts.map((a) => ({
      title: `${a.packageName}: ${a.osvIds.length} security ${a.osvIds.length === 1 ? "advisory" : "advisories"}`,
      detail: a.fixed ? `Fixed in ${a.fixed}` : null,
      url: null,
      severity: severityLabel(a.severity),
      repos: a.repos,
    })),
  ];
  return {
    type: "bulletin",
    org: await orgRef(db, orgId),
    stream: view.streamId ? { id: view.streamId, name: view.streamName ?? "" } : null,
    occurredAt: view.createdAt,
    title: view.subject || `Briff · ${view.weekLabel}`,
    summary: firstParagraph(view.summary),
    url: `${base}/b/${bulletinId}`,
    items,
  };
}

/** The alerts of one same-day batch the target's stream covers, one item per advisory. */
export async function alertEvent(
  db: PrismaClient,
  orgId: string,
  alertIds: string[],
  stream: { id: string; name: string } | null,
  occurredAt: Date
): Promise<DeliveryEvent | null> {
  const scoped = withOrg(db, orgId);
  const repoIds = stream
    ? (
        await scoped.streamRepo.findMany({
          where: { streamId: stream.id },
          select: { repoId: true },
        })
      ).map((r) => r.repoId)
    : null;
  const alerts = await scoped.alert.findMany({
    where: {
      id: { in: alertIds },
      resolvedAt: null,
      ...(repoIds ? { repoId: { in: repoIds } } : {}),
    },
    select: {
      repo: { select: { name: true } },
      advisory: {
        select: {
          osvId: true,
          summary: true,
          severity: true,
          exploitedAt: true,
          package: { select: { name: true } },
        },
      },
    },
  });
  if (alerts.length === 0) return null;
  const groups = new Map<string, { item: DeliveryItem; rank: number }>();
  for (const a of alerts) {
    const adv = a.advisory;
    const group = groups.get(adv.osvId) ?? {
      item: {
        title: `${adv.package.name}: ${adv.osvId}`,
        detail: adv.summary || null,
        url: `https://osv.dev/vulnerability/${encodeURIComponent(adv.osvId)}`,
        severity: severityLabel(adv.severity),
        ...(isExploited(adv) && { exploited: true }),
        repos: [],
      },
      rank: severityRank(adv.severity) + (isExploited(adv) ? 10 : 0),
    };
    if (!group.item.repos.includes(a.repo.name)) group.item.repos.push(a.repo.name);
    groups.set(adv.osvId, group);
  }
  const items = [...groups.values()]
    .sort((x, y) => y.rank - x.rank || x.item.title.localeCompare(y.item.title))
    .map((g) => ({ ...g.item, repos: g.item.repos.sort() }));
  const repos = new Set(alerts.map((a) => a.repo.name)).size;
  const n = items.length;
  const kinds = items.some((i) => i.exploited) ? "critical, high or exploited" : "critical or high";
  return {
    type: "alerts",
    org: await orgRef(db, orgId),
    stream,
    occurredAt,
    title: `Briff · ${n} new security ${n === 1 ? "advisory" : "advisories"}${stream ? ` · ${stream.name}` : ""}`,
    summary: `${n === 1 ? `A ${kinds} advisory affects` : `${n} ${kinds} advisories affect`} ${repos} ${repos === 1 ? "repo" : "repos"}.`,
    url: `${baseUrl()}/alerts`,
    items,
  };
}

const payloadSchema = z.discriminatedUnion("event", [
  z.object({
    orgId: z.string(),
    targetId: z.string(),
    event: z.literal("bulletin"),
    bulletinId: z.string(),
  }),
  z.object({
    orgId: z.string(),
    targetId: z.string(),
    event: z.literal("alerts"),
    batchId: z.string(),
    alertIds: z.array(z.string()).min(1),
    occurredAt: z.iso.datetime(),
  }),
]);

type Payload = z.infer<typeof payloadSchema>;

interface TargetJob {
  dedupeKey: string;
  payload: Payload;
}

export async function writeTargetJobs(tx: JobWriter, jobs: readonly TargetJob[]): Promise<number> {
  let created = 0;
  for (const job of jobs) {
    const res = await enqueueJobOnceIn(tx, "deliver-target", {
      dedupeKey: job.dedupeKey,
      payload: job.payload,
      maxAttempts: DELIVERY_MAX_ATTEMPTS,
    });
    if (res.created) created++;
  }
  return created;
}

async function enabledTargets(
  db: PrismaClient,
  orgId: string,
  event: "bulletin" | "alert"
): Promise<{ id: string; streamId: string | null }[]> {
  if (!targetsAllowed(await loadOrgLimits(db, orgId))) return [];
  return withOrg(db, orgId).deliveryTarget.findMany({
    where: { enabled: true, [event]: true },
    select: { id: true, streamId: true },
  });
}

/** One job per enabled target of the bulletin's stream (or of every stream). */
export async function bulletinJobs(
  db: PrismaClient,
  orgId: string,
  bulletin: { id: string; streamId: string | null }
): Promise<TargetJob[]> {
  return (await enabledTargets(db, orgId, "bulletin"))
    .filter((t) => t.streamId === null || t.streamId === bulletin.streamId)
    .map((t) => ({
      dedupeKey: `deliver:${t.id}:${bulletin.id}`,
      payload: { orgId, targetId: t.id, event: "bulletin", bulletinId: bulletin.id },
    }));
}

/**
 * The batch id: the same alert set is one batch, so a retried enqueue posts nothing twice. An alert
 * that came back after a fix counts as another one.
 */
export function alertBatchId(alerts: readonly { id: string; reopenedAt?: Date | null }[]): string {
  const keys = alerts.map((a) => (a.reopenedAt ? `${a.id}@${a.reopenedAt.toISOString()}` : a.id));
  return `alerts-${sha256Hex(keys.sort().join(",")).slice(0, 24)}`;
}

/** One job per enabled alert target whose stream (or every stream) has a repo of the batch. */
export async function alertJobs(
  db: PrismaClient,
  orgId: string,
  alertIds: readonly string[],
  now: Date = new Date()
): Promise<TargetJob[]> {
  if (alertIds.length === 0) return [];
  const targets = await enabledTargets(db, orgId, "alert");
  if (targets.length === 0) return [];
  const scoped = withOrg(db, orgId);
  const streamIds = [...new Set(targets.flatMap((t) => (t.streamId ? [t.streamId] : [])))];
  const alerts = await scoped.alert.findMany({
    where: { id: { in: [...alertIds] } },
    select: { id: true, repoId: true, reopenedAt: true },
  });
  const repoIds = new Set(alerts.map((a) => a.repoId));
  const covered = new Set(
    streamIds.length === 0
      ? []
      : (
          await scoped.streamRepo.findMany({
            where: { streamId: { in: streamIds }, repoId: { in: [...repoIds] } },
            select: { streamId: true },
          })
        ).map((r) => r.streamId)
  );
  const batchId = alertBatchId(alerts);
  return targets
    .filter((t) => t.streamId === null || covered.has(t.streamId))
    .map((t) => ({
      dedupeKey: `deliver:${t.id}:${batchId}`,
      payload: {
        orgId,
        targetId: t.id,
        event: "alerts",
        batchId,
        alertIds: [...alertIds],
        occurredAt: now.toISOString(),
      },
    }));
}

/** Queues the jobs on their own (tests, and callers with nothing else to record). */
export async function enqueueTargetJobs(
  db: PrismaClient,
  orgId: string,
  jobs: readonly TargetJob[]
): Promise<number> {
  if (jobs.length === 0) return 0;
  return withOrg(db, orgId).$transaction((tx) => writeTargetJobs(tx, jobs));
}

export async function enqueueBulletinDeliveries(
  db: PrismaClient,
  orgId: string,
  bulletin: { id: string; streamId: string | null }
): Promise<number> {
  return enqueueTargetJobs(db, orgId, await bulletinJobs(db, orgId, bulletin));
}

export async function enqueueAlertDeliveries(
  db: PrismaClient,
  orgId: string,
  alertIds: readonly string[],
  now: Date = new Date()
): Promise<number> {
  return enqueueTargetJobs(db, orgId, await alertJobs(db, orgId, alertIds, now));
}

/**
 * After the same-day email: marks the emailed alerts delivered and queues the target jobs for
 * the urgent ones, and the retries for members it did not reach, in one transaction, so an alert
 * is never retired without them.
 */
export async function markAlertsDelivered(
  db: PrismaClient,
  orgId: string,
  args: { deliveredIds: string[]; urgentIds: string[]; retries: readonly MemberMailRetry[] },
  log: Logger
): Promise<{ delivered: number; queued: number }> {
  let jobs: TargetJob[] = [];
  try {
    jobs = await alertJobs(db, orgId, args.urgentIds);
  } catch (err) {
    // Reading targets failed: keep the email bookkeeping; the posts are lost, not the email.
    log.error({ err, orgId }, "security: could not plan Slack / webhook delivery");
  }
  return withOrg(db, orgId).$transaction(async (tx) => {
    const res = await tx.alert.updateMany({
      where: { id: { in: args.deliveredIds } },
      data: { deliveredAt: new Date() },
    });
    await queueMemberMail(tx, args.retries, retryTime());
    return { delivered: res.count, queued: await writeTargetJobs(tx, jobs) };
  });
}

export interface DeliverDeps {
  post: PostFn;
}

async function eventFor(
  db: PrismaClient,
  payload: Payload,
  stream: { id: string; name: string } | null
): Promise<DeliveryEvent | null> {
  if (payload.event === "bulletin") return bulletinEvent(db, payload.orgId, payload.bulletinId);
  return alertEvent(db, payload.orgId, payload.alertIds, stream, new Date(payload.occurredAt));
}

/**
 * deliver-target. A target that is gone, turned off or no longer on the plan is skipped (and
 * kept). A failure is written to the target; a retryable one throws until the last attempt,
 * which records it and ends quietly: an owner's broken endpoint is not an operator alert.
 */
export async function runDeliverTarget(
  { db, log, jobId, payload: raw, attempt, maxAttempts }: JobContext,
  deps: DeliverDeps = { post: safePost }
): Promise<JobResult> {
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) {
    log.warn({ jobId }, "deliver-target: invalid payload, dropped");
    return { counts: { invalid: 1 } };
  }
  const payload = parsed.data;
  const target = await withOrg(db, payload.orgId).deliveryTarget.findFirst({
    where: { id: payload.targetId },
    select: {
      kind: true,
      url: true,
      secret: true,
      enabled: true,
      stream: { select: { id: true, name: true } },
    },
  });
  if (!target || !target.enabled) return { counts: { skipped: 1 } };
  if (!targetsAllowed(await loadOrgLimits(db, payload.orgId))) {
    return { counts: { skippedPlan: 1 } };
  }
  const event = await eventFor(db, payload, target.stream);
  if (!event) return { counts: { empty: 1 } };

  const result = await sendToStored(payload.orgId, target, event, jobId, deps.post);
  const where = { orgId: payload.orgId, targetId: payload.targetId, kind: target.kind };
  try {
    await recordDeliveryResult(db, payload.orgId, payload.targetId, result);
  } catch (err) {
    // Never let bookkeeping retry a post the endpoint already accepted.
    log.error({ err, ...where }, "deliver-target: could not record the result");
  }
  if (result.ok) {
    log.info({ ...where, status: result.status }, "deliver-target: delivered");
    return { counts: { delivered: 1 } };
  }
  const last = (attempt ?? 1) >= (maxAttempts ?? 1);
  if (result.retry && !last) throw new Error(`deliver-target: ${result.error}`);
  log.warn({ ...where, error: result.error }, "deliver-target: failed for good");
  return { counts: { failed: 1 } };
}

export function deliverTarget(ctx: JobContext): Promise<JobResult> {
  return runDeliverTarget(ctx);
}

/** "Send test": an owner posts the sample message now; the result is written to the target. */
export async function sendTestDelivery(
  db: PrismaClient,
  args: { orgId: string; userId: string; id: string },
  post: PostFn = safePost
): Promise<SendResult> {
  const scoped = withOrg(db, args.orgId);
  const member = await scoped.orgMember.findFirst({
    where: { userId: args.userId },
    select: { role: true },
  });
  if (member?.role !== "owner") throw new DeliveryTargetError("Only an owner can send a test.");
  const limits = await loadOrgLimits(db, args.orgId);
  if (!targetsAllowed(limits)) throw new DeliveryTargetError(notOnPlanMessage(limits));
  const target = await scoped.deliveryTarget.findFirst({
    where: { id: args.id },
    select: { kind: true, url: true, secret: true, stream: { select: { id: true, name: true } } },
  });
  if (!target) throw new DeliveryTargetError("That integration does not exist any more.");
  const event = testEvent({
    org: await orgRef(db, args.orgId),
    stream: target.stream,
    baseUrl: baseUrl(),
    now: new Date(),
  });
  const result = await sendToStored(args.orgId, target, event, `test-${randomUUID()}`, post);
  await recordDeliveryResult(db, args.orgId, args.id, result);
  return result;
}
