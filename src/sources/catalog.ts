import type { PrismaClient } from "@/generated/prisma/client";
import { SERVICES } from "@/lib/services";

import { withOrg } from "@/lib/db/with-org";
import { matchItem } from "@/lib/match/matcher";
import { loadOrgStacks } from "@/lib/match/stack";

import { CURATED_SOURCES, RETIRED_SOURCES } from "./curated";

/** Materialises the code-defined service table; returns key -> id. */
export async function syncServices(db: PrismaClient): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const service of SERVICES) {
    const row = await db.service.upsert({
      where: { key: service.key },
      create: { key: service.key, name: service.name, homepage: service.homepage ?? null },
      update: { name: service.name, homepage: service.homepage ?? null },
      select: { id: true },
    });
    ids.set(service.key, row.id);
  }
  return ids;
}

/** Upserts the curated feeds by URL; fetch state (etag, lastFetchedAt) is preserved. */
export async function syncCuratedSources(
  db: PrismaClient,
  serviceIds: Map<string, string>
): Promise<number> {
  for (const source of CURATED_SOURCES) {
    const data = {
      kind: source.kind,
      name: source.name,
      serviceId: source.serviceKey ? (serviceIds.get(source.serviceKey) ?? null) : null,
      keywords: source.traits,
      runtime: source.runtime ?? null,
      class: source.class ?? "news",
    };
    await db.source.upsert({
      where: { url: source.url },
      create: { url: source.url, ...data },
      update: data,
    });
  }
  await db.source.updateMany({
    where: { url: { in: [...RETIRED_SOURCES.disabled] }, enabled: true },
    data: { enabled: false, keywords: [] },
  });
  for (const { url, name } of RETIRED_SOURCES.toolFeeds) {
    await rematchToolFeed(db, url);
    await db.source.updateMany({
      where: { url, keywords: { has: "always" } },
      data: { keywords: [], kind: "github_releases", class: "releases", name },
    });
  }
  return CURATED_SOURCES.length;
}

/**
 * Hands the matches a feed made for everyone to the orgs that picked its tool, before the feed is
 * converted (an interrupted run repeats this). Items are matched only when they are new, so without
 * it a release already stored would reach nobody. Other orgs keep a match no stream accepts.
 */
async function rematchToolFeed(db: PrismaClient, url: string): Promise<void> {
  const source = await db.source.findFirst({
    where: { url, keywords: { has: "always" } },
    select: { id: true, runtime: true },
  });
  if (!source) return;
  const items = await db.item.findMany({
    where: { sourceId: source.id },
    select: { id: true, title: true, rawText: true },
  });
  const feed = {
    kind: "github_releases",
    url,
    serviceKey: null,
    traits: [],
    runtime: source.runtime,
  };
  for (const stack of await loadOrgStacks(db)) {
    const scoped = withOrg(db, stack.orgId);
    for (const item of items) {
      const match = matchItem(item, feed, stack);
      if (!match) continue;
      await scoped.itemMatch.updateMany({
        where: { itemId: item.id, reason: "trait:always" },
        data: {
          packageId: match.packageId,
          repoIds: match.repoIds,
          reason: match.reason,
          score: match.score,
        },
      });
    }
  }
}
