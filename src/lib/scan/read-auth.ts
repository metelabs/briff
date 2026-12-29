import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";

import { findScanTokenByHash } from "./token-store";
import { resolveReadAuth, type ReadAuth } from "./tokens";

/** Who a request with a read token is (`/api/mcp`, `/api/fixes`). */
export function readAuthOf(db: PrismaClient, request: Request): Promise<ReadAuth> {
  return resolveReadAuth(
    request.headers.get("authorization"),
    (hash) => findScanTokenByHash(db, hash),
    async (orgId, userId) => (await withOrg(db, orgId).orgMember.count({ where: { userId } })) > 0
  );
}
