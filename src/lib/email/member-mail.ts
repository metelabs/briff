import "server-only";

import { randomUUID } from "node:crypto";

import { z } from "zod";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import type { JobWriter } from "@/lib/jobs/queue";
import type { Logger } from "@/lib/log";
import type { JobContext, JobResult } from "@/worker/types";

import { sendMail, type MailMessage, type SmtpConfig } from "./mailer";
import { orgRecipients, type Recipient } from "./recipients";

// Mail to an org's members. A member whose send failed gets a job of their own that tries again,
// so one failure neither repeats the mail for the others nor loses it for that member.

export type MemberMailKind = "bulletin" | "security";

const payloadSchema = z.object({
  orgId: z.string(),
  userId: z.string(),
  kind: z.enum(["bulletin", "security"]),
  /** The bulletin edition in the mail: its stored email status follows the outcome. */
  bulletin: z.object({ id: z.string(), inputHash: z.string() }).optional(),
  mail: z.object({
    subject: z.string(),
    html: z.string(),
    text: z.string(),
    headers: z.record(z.string(), z.string()).optional(),
  }),
});
export type MemberMailRetry = z.infer<typeof payloadSchema>;

/** 30 s doubling up to 1 h (backoff.ts): about 6 hours before the operator is told. */
const MAX_ATTEMPTS = 12;

export interface MemberMailOutcome {
  sent: number;
  failed: number;
  /** Members to try again; written with `queueMemberMail` next to the caller's own bookkeeping. */
  retries: MemberMailRetry[];
  errors: string[];
}

export interface MemberMailArgs {
  orgId: string;
  kind: MemberMailKind;
  bulletin?: MemberMailRetry["bulletin"];
  recipients: readonly Recipient[];
  render: (recipient: Recipient) => Omit<MailMessage, "to">;
  smtp: SmtpConfig;
  log: Logger;
  heartbeat?: () => Promise<void>;
  /** After this time the remaining members go straight to `retries` (a caller holding a lock). */
  sendUntil?: number;
}

export async function mailMembers(args: MemberMailArgs): Promise<MemberMailOutcome> {
  const out: MemberMailOutcome = { sent: 0, failed: 0, retries: [], errors: [] };
  for (const recipient of args.recipients) {
    const mail = args.render(recipient);
    const retry = {
      orgId: args.orgId,
      userId: recipient.userId,
      kind: args.kind,
      bulletin: args.bulletin,
      mail,
    };
    if (args.sendUntil !== undefined && Date.now() > args.sendUntil) {
      out.retries.push(retry);
      continue;
    }
    await args.heartbeat?.();
    const result = await sendMail({ to: recipient.to, ...mail }, args.smtp);
    if (result.status === "sent") {
      out.sent++;
      continue;
    }
    const error = result.status === "failed" ? result.error : result.reason;
    const permanent = result.status === "failed" && result.permanent === true;
    out.failed++;
    out.errors.push(error);
    if (!permanent) out.retries.push(retry);
    args.log.warn(
      { orgId: args.orgId, userId: recipient.userId, kind: args.kind, permanent, error },
      "member mail: not sent"
    );
  }
  return out;
}

/** When a member whose send just failed is tried again. */
export const retryTime = (now = new Date()) => new Date(now.getTime() + 30_000);

export async function queueMemberMail(
  tx: Pick<JobWriter, "job">,
  retries: readonly MemberMailRetry[],
  runAfter: Date
): Promise<number> {
  for (const retry of retries) {
    await tx.job.create({
      data: {
        type: "member-mail",
        dedupeKey: `member-mail:${randomUUID()}`,
        payload: retry satisfies Prisma.InputJsonObject,
        runAfter,
        maxAttempts: MAX_ATTEMPTS,
      },
      select: { id: true },
    });
  }
  return retries.length;
}

/**
 * Ends a job's part: the mail names the org's repos, so only who it was for stays in the payload.
 * A bulletin nobody has received yet gets its send date, or, once no other member's job is left,
 * the status that says it was not sent.
 */
async function settle(
  db: PrismaClient,
  jobId: string,
  { orgId, userId, kind, bulletin }: MemberMailRetry,
  outcome: "sent" | "failed" | "skipped"
) {
  await withOrg(db, orgId).$transaction(async (tx) => {
    // Two last jobs ending together must not each count the other as still open.
    if (bulletin)
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${`member-mail:${bulletin.id}`}))`;
    await tx.job.updateMany({ where: { id: jobId }, data: { payload: { orgId, userId, kind } } });
    if (!bulletin) return;
    const undelivered = { ...bulletin, emailStatus: "sent" as const, emailSentAt: null };
    if (outcome === "sent") {
      await tx.bulletin.updateMany({ where: undelivered, data: { emailSentAt: new Date() } });
      return;
    }
    const others = await tx.job.count({
      where: {
        type: "member-mail",
        status: { in: ["pending", "running"] },
        payload: { path: ["bulletin", "id"], equals: bulletin.id },
      },
    });
    if (others === 0)
      await tx.bulletin.updateMany({ where: undelivered, data: { emailStatus: outcome } });
  });
}

/**
 * member-mail: one member's mail again, at the address they have now. A member who left or turned
 * the bulletin off gets nothing. The last failed attempt throws, which alerts the operator; an
 * address its own server refuses is the member's to fix and ends quietly.
 */
export async function memberMail(ctx: JobContext): Promise<JobResult> {
  const { db, log, jobId } = ctx;
  const retry = payloadSchema.parse(ctx.payload);
  const recipient = (await orgRecipients(db, retry.orgId)).find((r) => r.userId === retry.userId);
  if (!recipient || (retry.kind === "bulletin" && !recipient.bulletinEmail)) {
    await settle(db, jobId, retry, "skipped");
    return { counts: { skipped: 1 } };
  }
  // Rewritten since: the new edition was delivered on its own.
  if (
    retry.bulletin &&
    (await withOrg(db, retry.orgId).bulletin.count({ where: retry.bulletin })) === 0
  ) {
    await settle(db, jobId, retry, "skipped");
    return { counts: { superseded: 1 } };
  }
  await ctx.heartbeat();
  const result = await sendMail({ to: recipient.to, ...retry.mail });
  if (result.status === "sent" || (result.status === "failed" && result.permanent)) {
    // The mail is out: a failed clean-up must not run the job, and send it, again.
    await settle(db, jobId, retry, result.status === "sent" ? "sent" : "failed").catch(
      (err: unknown) => log.warn({ err, jobId }, "member mail: outcome not stored")
    );
    if (result.status === "sent") return { counts: { sent: 1 } };
    log.warn(
      { orgId: retry.orgId, userId: retry.userId, error: result.error },
      "member mail: address refused"
    );
    return { counts: { refused: 1 } };
  }
  if ((ctx.attempt ?? 1) >= (ctx.maxAttempts ?? 1)) await settle(db, jobId, retry, "failed");
  throw new Error(
    `member-mail: not sent: ${result.status === "failed" ? result.error : result.reason}`
  );
}
