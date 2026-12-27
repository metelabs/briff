import { signMailToken } from "./mail-token";

/** The page behind the footer link, and the endpoint a mail client posts to (RFC 8058). */
export function unsubscribeUrls(
  env: { BETTER_AUTH_URL: string; BETTER_AUTH_SECRET: string },
  member: { userId: string; orgId: string }
): { page: string; oneClick: string } {
  const base = env.BETTER_AUTH_URL.replace(/\/$/, "");
  const token = signMailToken(env.BETTER_AUTH_SECRET, "unsubscribe", member);
  return {
    page: `${base}/mail/unsubscribe?t=${token}`,
    oneClick: `${base}/api/unsubscribe?t=${token}`,
  };
}

export function unsubscribeHeaders(oneClickUrl: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${oneClickUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
