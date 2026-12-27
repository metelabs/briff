import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { verifyMailToken } from "@/lib/email/mail-token";

// What the signed links in emails do. The token is the authorisation: no session is needed, and a
// token only ever changes the one user or membership it names.

/** Confirms the saved delivery address when the token is from the latest link sent for it. */
export async function confirmDeliveryEmail(
  db: PrismaClient,
  secret: string,
  token: string
): Promise<boolean> {
  const claims = verifyMailToken(secret, "confirm-delivery", token);
  if (!claims) return false;
  const res = await db.user.updateMany({
    where: { id: claims.userId, deliveryEmailNonce: claims.nonce, deliveryEmail: { not: null } },
    data: { deliveryEmailVerifiedAt: new Date() },
  });
  return res.count === 1;
}

/** Turns the weekly bulletin off for the member; true also when it already was. */
export async function unsubscribeBulletin(
  db: PrismaClient,
  secret: string,
  token: string
): Promise<boolean> {
  const claims = verifyMailToken(secret, "unsubscribe", token);
  if (!claims) return false;
  const res = await withOrg(db, claims.orgId).orgMember.updateMany({
    where: { userId: claims.userId },
    data: { bulletinEmail: false },
  });
  return res.count === 1;
}
