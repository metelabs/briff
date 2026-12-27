import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Runs the confirmation that turns the second factor on, then ends every session from before it:
 * those devices never gave a code. The confirming device got a new session from Better Auth
 * (dated like its old one, so age cannot tell them apart).
 */
export async function endingOldSessions<T>(
  db: PrismaClient,
  userId: string,
  confirm: () => Promise<T>
): Promise<T> {
  const before = await db.session.findMany({ where: { userId }, select: { id: true } });
  const result = await confirm();
  await db.session.deleteMany({ where: { id: { in: before.map((s) => s.id) } } });
  return result;
}
