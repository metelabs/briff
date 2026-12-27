import "server-only";

import { createEmailVerificationToken } from "better-auth/api";

import type { PrismaClient } from "@/generated/prisma/client";
import { renderVerifyReminderEmail } from "@/lib/email/account-email";
import { UNVERIFIED_GRACE_MS } from "@/lib/email/delivery-rule";
import { sendMail, smtpConfig } from "@/lib/email/mailer";
import { getEnv } from "@/lib/env";
import { shortDate } from "@/lib/format";
import type { JobContext, JobResult } from "@/worker/types";

import { VERIFIED_CALLBACK, VERIFY_LINK_SECONDS } from "./verify-link";

const DAY_MS = 86_400_000;
/** Bulletins and alerts end at day 7; nothing more goes to an address nobody confirmed. */
const REMIND_AT_MS = [3 * DAY_MS, 6 * DAY_MS];

/** Whether an unverified account gets a reminder now: one from day 3 on, one on day 6. */
export function reminderDue(
  user: { createdAt: Date; verifyRemindedAt: Date | null },
  now: Date
): boolean {
  const age = now.getTime() - user.createdAt.getTime();
  if (age >= UNVERIFIED_GRACE_MS) return false;
  const stage = REMIND_AT_MS.findLast((at) => age >= at);
  if (stage === undefined) return false;
  const remindedAt = user.verifyRemindedAt?.getTime() ?? 0;
  return remindedAt < user.createdAt.getTime() + stage;
}

async function verificationUrl(user: { id: string; email: string }): Promise<string> {
  const env = getEnv();
  // The link Better Auth builds for its own verification emails.
  const token = await createEmailVerificationToken(
    env.BETTER_AUTH_SECRET,
    user.email,
    undefined,
    VERIFY_LINK_SECONDS,
    { userId: user.id }
  );
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  return `${base}/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(VERIFIED_CALLBACK)}`;
}

/** verify-reminder (daily): tells unverified accounts that their emails are about to stop. */
export async function verifyReminder(
  { db, log, heartbeat }: Pick<JobContext, "db" | "log" | "heartbeat">,
  now = new Date()
): Promise<JobResult> {
  const counts = { due: 0, sent: 0, failed: 0 };
  if (!smtpConfig()) return { counts };
  const users = await unverified(db, now);
  for (const user of users.filter((u) => reminderDue(u, now))) {
    counts.due++;
    await heartbeat();
    // Taken before the send, so an overlapping run cannot send it too; also skips an account
    // verified since the list was read.
    const mine = { id: user.id, emailVerified: false, email: user.email };
    const taken = await db.user.updateMany({
      where: { ...mine, verifyRemindedAt: user.verifyRemindedAt },
      data: { verifyRemindedAt: now },
    });
    if (taken.count === 0) continue;
    const stopsOn = shortDate(new Date(user.createdAt.getTime() + UNVERIFIED_GRACE_MS));
    const result = await sendMail({
      to: user.email,
      ...renderVerifyReminderEmail(await verificationUrl(user), stopsOn, getEnv().BETTER_AUTH_URL),
    });
    if (result.status === "sent") {
      counts.sent++;
      continue;
    }
    counts.failed++;
    log.warn({ userId: user.id, result }, "verify reminder: not sent");
    // Tomorrow's run tries again; an address that was refused counts as reminded to the end.
    const refused = result.status === "failed" && result.permanent;
    const graceEnd = new Date(user.createdAt.getTime() + UNVERIFIED_GRACE_MS);
    await db.user.updateMany({
      where: { ...mine, verifyRemindedAt: now },
      data: { verifyRemindedAt: refused ? graceEnd : user.verifyRemindedAt },
    });
  }
  log.info(counts, "verify reminder: done");
  return { counts };
}

function unverified(db: PrismaClient, now: Date) {
  return db.user.findMany({
    where: {
      emailVerified: false,
      createdAt: {
        gt: new Date(now.getTime() - UNVERIFIED_GRACE_MS),
        lte: new Date(now.getTime() - REMIND_AT_MS[0]),
      },
    },
    select: { id: true, email: true, createdAt: true, verifyRemindedAt: true },
  });
}
