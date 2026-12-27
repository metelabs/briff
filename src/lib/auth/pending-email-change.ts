import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Whether an email-change link was asked for before the account's password last changed. Better Auth
 * signs these links for 24 hours and stores nothing, so without this a new password would end the
 * sessions of whoever asked but not the change itself. The payload is only read here; the endpoint
 * checks the signature right after.
 */
export async function emailChangeVoided(db: PrismaClient, token: unknown): Promise<boolean> {
  const change = typeof token === "string" ? payloadOf(token) : null;
  if (!change) return false;
  const password = await db.account.findFirst({
    where: { userId: change.userId, providerId: "credential" },
    select: { updatedAt: true },
  });
  // `iat` has whole seconds; within the same one the order is unknown, so the link loses.
  return !!password && Math.floor(password.updatedAt.getTime() / 1000) >= change.askedAt;
}

function payloadOf(token: string): { userId: string; askedAt: number } | null {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")
    );
    if (typeof payload !== "object" || payload === null) return null;
    const { updateTo, userId, iat } = payload as Record<string, unknown>;
    if (typeof updateTo !== "string" || typeof userId !== "string") return null;
    return { userId, askedAt: typeof iat === "number" ? iat : 0 };
  } catch {
    return null;
  }
}
