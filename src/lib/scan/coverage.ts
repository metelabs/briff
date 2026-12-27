import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { smtpConfig } from "@/lib/email/mailer";
import { mailMembers, queueMemberMail, retryTime } from "@/lib/email/member-mail";
import { orgRecipients } from "@/lib/email/recipients";
import { renderScanGapEmail } from "@/lib/email/scan-gap-email";
import { getEnv } from "@/lib/env";
import { githubAppConfig } from "@/lib/github/config";
import { enqueueGithubScan } from "@/lib/github/flow";
import type { Logger } from "@/lib/log";
import type { JobContext, JobResult } from "@/worker/types";

import { scanGap } from "./scan-gap";

/**
 * scan-check (daily): asks GitHub about every connected installation, so a missed webhook cannot
 * leave a repo behind and a quiet repo still counts as checked, then tells each org once about
 * repos in a stream that are no longer scanned. "No alerts" would otherwise look the same as
 * "not looking".
 */
export async function scanCheck(ctx: JobContext): Promise<JobResult> {
  const { db, log, heartbeat } = ctx;
  const now = new Date();
  const counts = { rescans: 0, gaps: 0, orgsNotified: 0, emailsSent: 0, emailsFailed: 0 };
  const rescan = githubAppConfig() !== null;
  for (const org of await db.org.findMany({ select: { id: true } })) {
    await heartbeat();
    if (rescan) {
      const installations = await withOrg(db, org.id).githubInstallation.findMany({
        where: { suspendedAt: null },
        select: { installationId: true },
      });
      for (const { installationId } of installations) {
        await enqueueGithubScan(db, { installationId });
        counts.rescans++;
      }
    }
    const notified = await notifyScanGaps(db, org.id, log, now, heartbeat);
    counts.gaps += notified.gaps;
    counts.emailsSent += notified.sent;
    counts.emailsFailed += notified.failed;
    if (notified.sent > 0) counts.orgsNotified++;
  }
  log.info(counts, "scan check: done");
  return { counts };
}

/** One email per org for the gaps not reported yet; a repo is reported again only after it was scanned. */
export async function notifyScanGaps(
  db: PrismaClient,
  orgId: string,
  log: Logger,
  now = new Date(),
  heartbeat: () => Promise<void> = async () => {}
): Promise<{ gaps: number; sent: number; failed: number }> {
  const scoped = withOrg(db, orgId);
  const repos = await scoped.repo.findMany({
    // Manual stacks have no scan; a repo in no stream sends nothing anyway.
    where: { included: true, source: { not: "manual" }, scanGapNotifiedAt: null },
    select: {
      id: true,
      name: true,
      lastScannedAt: true,
      scanIssue: true,
      githubInstallation: { select: { suspendedAt: true } },
    },
    orderBy: { name: "asc" },
  });
  const gaps = repos.flatMap((r) => {
    const reason = scanGap(r, now);
    return reason ? [{ id: r.id, name: r.name, reason }] : [];
  });
  const smtp = smtpConfig();
  if (gaps.length === 0 || !smtp) return { gaps: gaps.length, sent: 0, failed: 0 };
  const mail = await mailMembers({
    orgId,
    kind: "security",
    recipients: await orgRecipients(db, orgId),
    render: () => renderScanGapEmail(gaps, getEnv().BETTER_AUTH_URL),
    smtp,
    log,
    heartbeat,
  });
  if (mail.sent > 0)
    await scoped.$transaction(async (tx) => {
      await tx.repo.updateMany({
        where: { id: { in: gaps.map((g) => g.id) } },
        data: { scanGapNotifiedAt: now },
      });
      await queueMemberMail(tx, mail.retries, retryTime());
    });
  return { gaps: gaps.length, sent: mail.sent, failed: mail.failed };
}
