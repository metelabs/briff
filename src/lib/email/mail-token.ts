import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

// Signed links in emails that work without a session: confirming a delivery address and
// unsubscribing from the weekly bulletin. Format: base64url(JSON) "." base64url(hmac); each
// purpose has its own key, so a token of one is never valid for the other.

const DAY_SECONDS = 86_400;

const PURPOSES = {
  "confirm-delivery": {
    ttlDays: 3,
    schema: z.object({ userId: z.string(), email: z.string(), exp: z.number() }),
  },
  // Long: the link sits in old bulletins, and unsubscribing must keep working from them.
  unsubscribe: {
    ttlDays: 400,
    schema: z.object({ userId: z.string(), orgId: z.string(), exp: z.number() }),
  },
} as const;

type Purpose = keyof typeof PURPOSES;
type Claims<P extends Purpose> = Omit<z.infer<(typeof PURPOSES)[P]["schema"]>, "exp">;

function mac(secret: string, purpose: Purpose, payload: string): Buffer {
  const key = createHmac("sha256", secret).update(`briff:${purpose}:v1`).digest();
  return createHmac("sha256", key).update(payload).digest();
}

export function signMailToken<P extends Purpose>(
  secret: string,
  purpose: P,
  claims: Claims<P>,
  now: Date = new Date()
): string {
  const exp = Math.floor(now.getTime() / 1000) + PURPOSES[purpose].ttlDays * DAY_SECONDS;
  const payload = Buffer.from(JSON.stringify({ ...claims, exp })).toString("base64url");
  return `${payload}.${mac(secret, purpose, payload).toString("base64url")}`;
}

export function verifyMailToken<P extends Purpose>(
  secret: string,
  purpose: P,
  token: string,
  now: Date = new Date()
): Claims<P> | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = mac(secret, purpose, payload);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const parsed = PURPOSES[purpose].schema.safeParse(
    JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
  );
  if (!parsed.success || parsed.data.exp * 1000 < now.getTime()) return null;
  return parsed.data as unknown as Claims<P>;
}
