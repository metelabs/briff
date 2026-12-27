import type { PrismaClient } from "@/generated/prisma/client";
import { renderBulletinEmail } from "@/lib/email/bulletin-email";
import { smtpConfig } from "@/lib/email/mailer";
import { queueMemberMail, type MemberMailRetry } from "@/lib/email/member-mail";
import { orgRecipients } from "@/lib/email/recipients";
import { withOrg } from "@/lib/db/with-org";
import { bulletinJobs, writeTargetJobs } from "@/lib/delivery-targets/deliver";
import { unsubscribeHeaders, unsubscribeUrls } from "@/lib/email/unsubscribe";
import { getEnv } from "@/lib/env";
import { signFeedbackToken } from "@/lib/feedback-token";
import type { Logger } from "@/lib/log";

import { loadBulletinView } from "./bulletin-view";

export interface DeliveryCounts {
  /** One member-mail job per member who gets the bulletin. */
  emailsQueued: number;
  emailSkipped: number;
  /** Slack / webhook posts queued for this bulletin (once per target, ever). */
  targetsQueued: number;
}

/** Queues the bulletin email of every org member, each with their own signed feedback links. */
export async function deliverBulletin(
  db: PrismaClient,
  orgId: string,
  bulletinId: string,
  log: Logger
): Promise<DeliveryCounts> {
  const env = getEnv();
  const counts: DeliveryCounts = {
    emailsQueued: 0,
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
  const smtp = smtpConfig() !== null;
  if (!smtp) log.warn({ bulletinId }, "deliver: SMTP not configured, email skipped");
  const mails = (smtp ? recipients : []).map((recipient): MemberMailRetry => {
    const unsubscribe = unsubscribeUrls(env, { userId: recipient.userId, orgId });
    return {
      orgId,
      userId: recipient.userId,
      kind: "bulletin",
      bulletin: { id: bulletinId, inputHash },
      mail: {
        ...renderBulletinEmail(view, {
          baseUrl: env.BETTER_AUTH_URL,
          token: signFeedbackToken(env.BETTER_AUTH_SECRET, bulletinId, recipient.userId),
          unsubscribeUrl: unsubscribe.page,
        }),
        headers: unsubscribeHeaders(unsubscribe.oneClick),
      },
    };
  });
  let jobs: Awaited<ReturnType<typeof bulletinJobs>> = [];
  try {
    jobs = await bulletinJobs(db, orgId, { id: bulletinId, streamId: view.streamId });
  } catch (err) {
    log.error({ err, bulletinId }, "deliver: could not plan Slack / webhook delivery");
  }
  // The status and every job are written together, and only by the run that moves the status: a
  // second worker on the same job, or a rerun after a crash, finds the edition taken and queues
  // nothing. Each member's own job then sends their mail and sets emailSentAt.
  await withOrg(db, orgId).$transaction(async (tx) => {
    const taken = await tx.bulletin.updateMany({
      where: { id: bulletinId, inputHash, emailStatus: { not: "sent" } },
      data: {
        emailStatus: mails.length > 0 ? "sent" : "skipped",
        emailError: null,
        emailSentAt: null,
      },
    });
    if (taken.count === 0) return;
    counts.emailsQueued = await queueMemberMail(tx, mails, new Date());
    counts.emailSkipped = recipients.length - mails.length;
    counts.targetsQueued = await writeTargetJobs(tx, jobs);
  });
  return counts;
}
