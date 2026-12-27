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
import { enqueueJob } from "@/lib/jobs/queue";
import type { Logger } from "@/lib/log";
import type { JobContext, JobResult } from "@/worker/types";

import { scanGap } from "./scan-gap";

/** The notices wait this long for the rescans, GitHub's hourly rate limit included. */
const NOTICE_DELAY_MS = 4 * 3_600_000;

const isNoticeStep = (payload: unknown) =>
  typeof payload === "object" && payload !== null && "notify" in payload;

/**
 * scan-check (daily), two steps. First it asks GitHub about every connected installation, so a
 * missed webhook cannot leave a repo behind and a quiet repo still counts as checked. Hours later
 * its own follow-up tells each org once about repos in a stream that are still not scanned: "no
 * alerts" would otherwise look the same as "not looking".
 */
export async function scanCheck(ctx: JobContext): Promise<JobResult> {
  const { db, log, heartbeat, payload } = ctx;
  const orgs = await db.org.findMany({ select: { id: true } });
  if (isNoticeStep(payload)) {
    const counts = { gaps: 0, emailsSent: 0, emailsFailed: 0 };
    for (const org of orgs) {
      await heartbeat();
      const notified = await notifyScanGaps(db, org.id, log, new Date(), heartbeat);
      counts.gaps += notified.gaps;
      counts.emailsSent += notified.sent;
      counts.emailsFailed += notified.failed;
    }
    log.info(counts, "scan check: notices done");
    return { counts };
  }
  const counts = { rescans: 0 };
  for (const org of githubAppConfig() ? orgs : []) {
    await heartbeat();
    const installations = await withOrg(db, org.id).githubInstallation.findMany({
      where: { suspendedAt: null },
      select: { installationId: true },
    });
    for (const { installationId } of installations) {
      await enqueueGithubScan(db, { installationId });
      counts.rescans++;
    }
  }
  await enqueueJob(db, "scan-check", {
    dedupeKey: "scan-check:notify",
    payload: { notify: true },
    runAfter: new Date(Date.now() + NOTICE_DELAY_MS),
  });
  log.info(counts, "scan check: rescans queued");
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
    return reason ? [{ ...r, reason }] : [];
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
  // Nobody reached: the retries carry the notice, which a scan before tomorrow would otherwise end.
  if (mail.sent > 0 || mail.retries.length > 0)
    await scoped.$transaction(async (tx) => {
      // Only while nothing changed: a scan that finished during the send closed its gap.
      for (const { id, lastScannedAt, scanIssue } of gaps)
        await tx.repo.updateMany({
          where: { id, lastScannedAt, scanIssue },
          data: { scanGapNotifiedAt: now },
        });
      await queueMemberMail(tx, mail.retries, retryTime());
    });
  return { gaps: gaps.length, sent: mail.sent, failed: mail.failed };
}
