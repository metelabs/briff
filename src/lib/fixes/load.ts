import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { matchRepos } from "@/lib/mcp/answers";
import { attachInstalls } from "@/pipeline/bulletin-view";
import type { FixPlan } from "@fix/plan";

import { fixPlan } from "./plan";

/** The plan for the org's repo of this name; null when it has none. */
export async function loadFixPlan(
  db: PrismaClient,
  orgId: string,
  asked: string
): Promise<FixPlan | null> {
  const scoped = withOrg(db, orgId);
  const repos = matchRepos(
    await scoped.repo.findMany({
      where: { source: { not: "manual" } },
      select: { id: true, name: true, included: true },
    }),
    asked
  );
  // One repo can be two rows (uploaded and through the GitHub App), but two names are two repos.
  if (new Set(repos.map((r) => r.name)).size !== 1) return null;
  const watched = repos.filter((r) => r.included);
  const alerts = await scoped.alert.findMany({
    where: { resolvedAt: null, repoId: { in: watched.map((r) => r.id) } },
    select: {
      repoId: true,
      kind: true,
      reviewedAt: true,
      advisory: {
        select: {
          osvId: true,
          severity: true,
          aliases: true,
          exploitedAt: true,
          affected: true,
          package: { select: { id: true, name: true, ecosystem: true } },
        },
      },
    },
  });
  return fixPlan(repos[0].name, watched.length > 0, await attachInstalls(scoped, alerts));
}
