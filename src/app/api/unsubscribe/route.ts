import { getDb } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { unsubscribeBulletin } from "@/lib/mail-links";

// One-click unsubscribe (RFC 8058): mail clients POST here, without cookies. Only POST acts, so a
// link scanner that opens URLs changes nothing.
export async function POST(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const ok = await unsubscribeBulletin(getDb(), getEnv().BETTER_AUTH_SECRET, token);
  return Response.json({ ok }, { status: ok ? 200 : 400 });
}

export function GET(request: Request): Response {
  const url = new URL("/mail/unsubscribe", getEnv().BETTER_AUTH_URL);
  url.search = new URL(request.url).search;
  return Response.redirect(url, 303);
}
