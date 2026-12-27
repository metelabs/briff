import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  renderDeliveryConfirmationEmail,
  renderEmailChangeNotice,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from "@/lib/email/account-email";
import type { RenderedEmail } from "@/lib/email/bulletin-email";
import { signMailToken } from "@/lib/email/mail-token";
import { sendMail } from "@/lib/email/mailer";
import { getEnv } from "@/lib/env";
import { log } from "@/lib/log";

async function deliver(
  kind: string,
  userId: string,
  to: string,
  email: RenderedEmail,
  url: string
): Promise<boolean> {
  const result = await sendMail({ to, ...email });
  if (result.status === "sent") {
    log.info({ userId, kind }, "auth: email sent");
    return true;
  }
  // Without SMTP a developer still needs the link; never log it in production.
  const devLink = result.status === "skipped" && getEnv().NODE_ENV !== "production";
  log.warn({ userId, kind, result, ...(devLink ? { link: url } : {}) }, "auth: email not sent");
  return false;
}

export async function sendPasswordResetEmail(user: { id: string; email: string }, url: string) {
  const email = renderPasswordResetEmail(url, getEnv().BETTER_AUTH_URL);
  await deliver("reset-password", user.id, user.email, email, url);
}

/**
 * Better Auth calls this for sign-up, resend and email change; for a change `user.email`
 * is already the new address while the stored row still has the old one.
 */
export async function sendVerificationEmailTo(
  db: PrismaClient,
  user: { id: string; email: string },
  url: string
) {
  const stored = await db.user.findUnique({ where: { id: user.id }, select: { email: true } });
  const kind = stored && stored.email !== user.email ? "change-email" : "sign-up";
  const instanceUrl = getEnv().BETTER_AUTH_URL;
  if (stored && kind === "change-email") {
    // First, so the owner hears about it even when the new address refuses its mail.
    const notice = renderEmailChangeNotice(user.email, instanceUrl);
    await deliver("change-email-notice", user.id, stored.email, notice, instanceUrl);
  }
  const email = renderVerificationEmail(url, kind, instanceUrl);
  await deliver(`verify-${kind}`, user.id, user.email, email, url);
}

/** Asks the owner of a new delivery address to confirm it; false when the email did not go out. */
export async function sendDeliveryConfirmation(user: {
  id: string;
  email: string;
  deliveryEmail: string;
  nonce: string;
}): Promise<boolean> {
  const env = getEnv();
  const token = signMailToken(env.BETTER_AUTH_SECRET, "confirm-delivery", {
    userId: user.id,
    nonce: user.nonce,
  });
  const url = `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/mail/confirm?t=${token}`;
  const email = renderDeliveryConfirmationEmail(url, user.email, env.BETTER_AUTH_URL);
  return deliver("confirm-delivery", user.id, user.deliveryEmail, email, url);
}
