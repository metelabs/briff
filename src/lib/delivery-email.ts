import "server-only";

import { randomUUID } from "node:crypto";

import type { PrismaClient } from "@/generated/prisma/client";
import { sendDeliveryConfirmation } from "@/lib/auth/auth-email";
import { deliveryConfirmationAllowed } from "@/lib/auth/signup-limit";

export type DeliverySave = "account" | "unchanged" | "sent" | "failed" | "limited";

/**
 * Saves where a user's bulletins and alerts go. An address other than the account's gets a link
 * and is used only once that was opened (`deliveryAddress`), so nobody can point Briff's mail at
 * someone else. Saving an unconfirmed address again sends a new link.
 */
export async function saveDeliveryEmail(
  db: PrismaClient,
  userId: string,
  address: string
): Promise<DeliverySave> {
  // The user row is the signed-in user's own (not tenant data).
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, deliveryEmail: true, deliveryEmailVerifiedAt: true },
  });
  if (address === "" || address.toLowerCase() === user.email.toLowerCase()) {
    await db.user.update({
      where: { id: userId },
      data: { deliveryEmail: null, deliveryEmailVerifiedAt: null, deliveryEmailNonce: null },
    });
    return "account";
  }
  if (address === user.deliveryEmail && user.deliveryEmailVerifiedAt) return "unchanged";
  if (!deliveryConfirmationAllowed(userId)) return "limited";
  const nonce = randomUUID();
  await db.user.update({
    where: { id: userId },
    data: { deliveryEmail: address, deliveryEmailVerifiedAt: null, deliveryEmailNonce: nonce },
  });
  const sent = await sendDeliveryConfirmation({
    id: userId,
    email: user.email,
    deliveryEmail: address,
    nonce,
  });
  return sent ? "sent" : "failed";
}
