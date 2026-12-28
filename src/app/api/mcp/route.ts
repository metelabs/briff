import { createMcpHandler, originValidationResponse } from "@modelcontextprotocol/server";

import { getDb } from "@/lib/db/client";
import { withOrg } from "@/lib/db/with-org";
import { mcpRequestAllowed } from "@/lib/auth/signup-limit";
import { getEnv } from "@/lib/env";
import { readCapped } from "@/lib/http/read-capped";
import { log } from "@/lib/log";
import { briffMcpServer } from "@/lib/mcp/server";
import { findScanTokenByHash, noteTokenUse } from "@/lib/scan/token-store";
import { resolveReadAuth } from "@/lib/scan/tokens";

const MAX_BYTES = 64 * 1024;

const refuse = (status: number, message: string, headers?: HeadersInit) =>
  Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32000, message } },
    { status, headers }
  );

/** Coding agents' read-only endpoint (docs/CODING-AGENTS.md); the token decides the org. */
async function handle(request: Request): Promise<Response> {
  const foreign = originValidationResponse(request, [new URL(getEnv().BETTER_AUTH_URL).hostname]);
  if (foreign) return foreign;
  const db = getDb();
  const auth = await resolveReadAuth(
    request.headers.get("authorization"),
    (hash) => findScanTokenByHash(db, hash),
    async (orgId, userId) => (await withOrg(db, orgId).orgMember.count({ where: { userId } })) > 0
  );
  if (!auth.ok) {
    return refuse(
      401,
      "Send a Briff read token (Settings → Coding agents) as Authorization: Bearer <token>.",
      { "www-authenticate": "Bearer" }
    );
  }
  if (!mcpRequestAllowed(auth.tokenId)) {
    return refuse(429, "Too many requests with this token. Try again in an hour.", {
      "retry-after": "3600",
    });
  }
  const body = await readCapped(request, MAX_BYTES);
  if (!body) return refuse(413, "The request is too large.");
  await noteTokenUse(db, auth.orgId, auth.tokenId, new Date());

  // The token stays here: the protocol code gets neither it nor the caller's cookies.
  const headers = new Headers(request.headers);
  headers.delete("authorization");
  headers.delete("cookie");
  const handler = createMcpHandler(() => briffMcpServer(db, auth.orgId), {
    // The tool list never changes; an open stream per agent would hold a connection for nothing.
    maxSubscriptions: 0,
    onerror: (err) => {
      // Every agent asks for the stream once and goes on without it.
      if (err.message.startsWith("subscriptions/listen refused")) return;
      log.warn({ err, orgId: auth.orgId }, "mcp: request failed");
    },
  });
  return handler.fetch(
    new Request(request.url, {
      method: request.method,
      headers,
      body: request.method === "POST" ? new TextDecoder().decode(body) : undefined,
    })
  );
}

export { handle as DELETE, handle as GET, handle as POST };
