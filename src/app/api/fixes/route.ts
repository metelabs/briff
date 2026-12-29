import { mcpRequestAllowed } from "@/lib/auth/signup-limit";
import { getDb } from "@/lib/db/client";
import { loadFixPlan } from "@/lib/fixes/load";
import { readAuthOf } from "@/lib/scan/read-auth";
import { noteTokenUse } from "@/lib/scan/token-store";

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

/** `GET /api/fixes?repo=owner/name`: the npm updates a repo needs, for the briff-fix action. */
export async function GET(request: Request): Promise<Response> {
  const db = getDb();
  const auth = await readAuthOf(db, request);
  if (!auth.ok) {
    return answer(
      401,
      {
        error:
          "Send a Briff read token (Settings → Coding agents) as Authorization: Bearer <token>.",
      },
      { "www-authenticate": "Bearer" }
    );
  }
  if (!mcpRequestAllowed(auth.tokenId)) {
    return answer(
      429,
      { error: "Too many requests with this token. Try again in an hour." },
      { "retry-after": "3600" }
    );
  }
  const repo = new URL(request.url).searchParams.get("repo")?.trim() ?? "";
  if (!repo || repo.length > 200) return answer(400, { error: "Name the repo: ?repo=owner/name." });
  await noteTokenUse(db, auth.orgId, auth.tokenId, new Date());
  const plan = await loadFixPlan(db, auth.orgId, repo);
  return plan
    ? answer(200, plan)
    : answer(404, { error: "Briff has no single repo of that name." });
}
