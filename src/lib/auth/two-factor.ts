import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";

/** What an after-hook of Better Auth knows about the request. */
interface AuthResult {
  path: string;
  context: {
    /** The session the request came with. */
    session: { user: { id: string } } | null;
    /** The one it leaves with, when a new one was made. */
    newSession: { session: { token: string }; user: { id: string } } | null;
  };
}

/**
 * Ends every other session once a first code turned the second factor on: those devices never gave
 * one. Better Auth then swaps the session of the confirming device; a sign-in with a code makes a
 * new session too, but comes without one.
 */
export async function endSessionsWithoutCode(
  db: PrismaClient,
  { path, context: { session, newSession } }: AuthResult
): Promise<void> {
  if (path !== "/two-factor/verify-totp" || !session || !newSession) return;
  await db.session.deleteMany({
    where: { userId: newSession.user.id, token: { not: newSession.session.token } },
  });
}
