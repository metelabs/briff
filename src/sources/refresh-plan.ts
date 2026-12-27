import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { ECOSYSTEMS } from "@scan/ecosystems";

export interface RefreshPackage {
  id: string;
  name: string;
  ecosystem: string;
}

/** Packages looked up per run; known ones get up to half of it while new ones are waiting. */
export const BATCH_LIMIT = 2500;
const KNOWN_SHARE = BATCH_LIMIT / 2;
/** Just under a day, so a daily run always finds yesterday's packages due. */
const STALE_AFTER_MS = 20 * 60 * 60_000;
/** A name the registry does not have (a private package, a typo) is asked again weekly. */
const UNKNOWN_AFTER_MS = 7 * 86_400_000;

const select = { id: true, name: true, ecosystem: true } as const;

/** One from each list in turn, without repeats, until `limit`: a long list cannot crowd out a short one. */
export function takeInTurns<T extends { id: string }>(
  lists: readonly (readonly T[])[],
  limit: number
): T[] {
  const out = new Map<string, T>();
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++)
    for (const list of lists) {
      if (out.size >= limit) return [...out.values()];
      if (i < list.length) out.set(list[i].id, list[i]);
    }
  return [...out.values()];
}

/**
 * The packages this run looks up. Names never found in their registry are shared out per org, so
 * one org with a huge or made-up dependency list only delays itself; known packages, which every
 * org's version comparisons read, keep their half of the run whatever is waiting.
 */
export async function packagesToRefresh(
  db: PrismaClient,
  now = new Date(),
  limit = BATCH_LIMIT,
  knownShare = KNOWN_SHARE
): Promise<RefreshPackage[]> {
  const ecosystem = { in: [...ECOSYSTEMS] };
  const known = await db.package.findMany({
    where: {
      ecosystem,
      latestVersion: { not: null },
      dependencies: { some: { direct: true } },
      OR: [
        { lastRefreshedAt: null },
        { lastRefreshedAt: { lt: new Date(now.getTime() - STALE_AFTER_MS) } },
      ],
    },
    select,
    orderBy: { lastRefreshedAt: { sort: "asc", nulls: "first" } },
    take: limit,
  });

  const orgs = await db.org.findMany({ select: { id: true }, orderBy: { id: "asc" } });
  const waiting: RefreshPackage[][] = [];
  for (const org of orgs) {
    const rows = await withOrg(db, org.id).dependency.findMany({
      where: {
        direct: true,
        package: {
          ecosystem,
          latestVersion: null,
          OR: [
            { lastRefreshedAt: null },
            { lastRefreshedAt: { lt: new Date(now.getTime() - UNKNOWN_AFTER_MS) } },
          ],
        },
      },
      distinct: ["packageId"],
      select: { package: { select } },
      orderBy: [
        { package: { lastRefreshedAt: { sort: "asc", nulls: "first" } } },
        { packageId: "asc" },
      ],
      take: limit,
    });
    if (rows.length > 0) waiting.push(rows.map((r) => r.package));
  }
  // Another org goes first every hour: with more orgs waiting than places, the order decides.
  const first = Math.floor(now.getTime() / 3_600_000) % Math.max(1, waiting.length);
  const turns = [...waiting.slice(first), ...waiting.slice(0, first)];
  const unknown = takeInTurns(turns, limit - Math.min(known.length, knownShare));
  return [...unknown, ...known.slice(0, limit - unknown.length)];
}
