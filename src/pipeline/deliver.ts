import type { PrismaClient } from "@/generated/prisma/client";
import { renderBulletinEmail } from "@/lib/email/bulletin-email";
import { smtpConfig } from "@/lib/email/mailer";
import {
  mailMembers,
  queueMemberMail,
  retryTime,
  type MemberMailRetry,
} from "@/lib/email/member-mail";
import { orgRecipients } from "@/lib/email/recipients";
import { withOrg } from "@/lib/db/with-org";
import { bulletinJobs, writeTargetJobs } from "@/lib/delivery-targets/deliver";
import { unsubscribeHeaders, unsubscribeUrls } from "@/lib/email/unsubscribe";
import { getEnv } from "@/lib/env";
import { signFeedbackToken } from "@/lib/feedback-token";
import type { Logger } from "@/lib/log";

import { loadBulletinView } from "./bulletin-view";

export interface DeliveryCounts {
  emailsSent: number;
  emailsFailed: number;
  emailSkipped: number;
  /** Slack / webhook posts queued for this bulletin (once per target, ever). */
  targetsQueued: number;
}

/** Emails the bulletin to every org member, each with their own signed feedback links. */
export async function deliverBulletin(
  db: PrismaClient,
  orgId: string,
  bulletinId: string,
  log: Logger,
  heartbeat: () => Promise<void> = async () => {}
): Promise<DeliveryCounts> {
  const env = getEnv();
  const counts: DeliveryCounts = {
    emailsSent: 0,
    emailsFailed: 0,
    emailSkipped: 0,
    targetsQueued: 0,
  };
  const view = await loadBulletinView(db, orgId, bulletinId);
  if (!view) throw new Error(`bulletin ${bulletinId} not found for org ${orgId}`);
  if (view.preview) throw new Error(`bulletin ${bulletinId} is a preview and is never emailed`);

  const recipients = (await orgRecipients(db, orgId)).filter((r) => r.bulletinEmail);
  const { inputHash } = await withOrg(db, orgId).bulletin.findFirstOrThrow({
    where: { id: bulletinId },
    select: { inputHash: true },
  });
  const smtp = smtpConfig();
  let errors: string[] = [];
  let retries: MemberMailRetry[] = [];
  if (!smtp) {
    counts.emailSkipped = recipients.length;
    log.warn({ bulletinId }, "deliver: SMTP not configured, email skipped");
  } else {
    const mail = await mailMembers({
      orgId,
      kind: "bulletin",
      bulletin: { id: bulletinId, inputHash },
      recipients,
      render: (recipient) => {
        const unsubscribe = unsubscribeUrls(env, { userId: recipient.userId, orgId });
        return {
          ...renderBulletinEmail(view, {
            baseUrl: env.BETTER_AUTH_URL,
            token: signFeedbackToken(env.BETTER_AUTH_SECRET, bulletinId, recipient.userId),
            unsubscribeUrl: unsubscribe.page,
          }),
          headers: unsubscribeHeaders(unsubscribe.oneClick),
        };
      },
      smtp,
      log,
      // Keeps the job's lock, but never stops halfway: the members already mailed are only on
      // record once all were tried.
      heartbeat: () =>
        heartbeat().catch((err: unknown) =>
          log.warn({ err, bulletinId }, "deliver: heartbeat failed")
        ),
    });
    counts.emailsSent = mail.sent;
    counts.emailsFailed = mail.failed;
    retries = mail.retries;
    errors = mail.errors;
  }
  let jobs: Awaited<ReturnType<typeof bulletinJobs>> = [];
  try {
    jobs = await bulletinJobs(db, orgId, { id: bulletinId, streamId: view.streamId });
  } catch (err) {
    log.error({ err, bulletinId }, "deliver: could not plan Slack / webhook delivery");
  }
  // The email outcome and the target jobs are written together: a bulletin is never marked
  // sent (and so never retried) without its posts queued.
  counts.targetsQueued = await withOrg(db, orgId).$transaction(async (tx) => {
    await tx.bulletin.update({
      where: { id: bulletinId },
      data: {
        // "sent" without emailSentAt: every send failed and the member-mail jobs own the retry, so
        // a second weekly run must not send it again. No recipients: every member unsubscribed.
        emailStatus:
          !smtp || recipients.length === 0
            ? "skipped"
            : counts.emailsSent > 0 || retries.length > 0
              ? "sent"
              : "failed",
        emailError: errors.length > 0 ? errors.join("; ").slice(0, 1000) : null,
        emailSentAt: counts.emailsSent > 0 ? new Date() : null,
      },
    });
    await queueMemberMail(tx, retries, retryTime());
    return writeTargetJobs(tx, jobs);
  });
  return counts;
}
