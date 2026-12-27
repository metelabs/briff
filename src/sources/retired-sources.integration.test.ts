import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";

import { syncCuratedSources } from "./catalog";
import { CURATED_SOURCES, RETIRED_SOURCES } from "./curated";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("feeds that went to every org", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const changelog = RETIRED_SOURCES.disabled[0];
  const feed = RETIRED_SOURCES.toolFeeds[0].url;

  const suffix = crypto.randomUUID().slice(0, 8);
  const orgs: string[] = [];

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: { in: orgs } } });
    await db.source.deleteMany({ where: { url: { in: [changelog, feed] } } });
    await db.$disconnect();
  });

  it("hands a stored release to the org that picked the tool, and to no other", async () => {
    const source = {
      kind: "rss" as const,
      name: "old",
      keywords: ["always"],
      enabled: true,
      class: "news" as const,
    };
    const { id: sourceId } = await db.source.upsert({
      where: { url: feed },
      create: { url: feed, ...source },
      update: source,
    });
    const item = await db.item.create({
      data: {
        sourceId,
        title: "Dokploy v0.99.0",
        url: `https://github.com/Dokploy/dokploy/releases/tag/${suffix}`,
        contentHash: `retired-${suffix}`,
        publishedAt: new Date(),
      },
    });
    const { id: packageId } = await db.package.upsert({
      where: { ecosystem_name: { ecosystem: "GitHub", name: "Dokploy/dokploy" } },
      create: { ecosystem: "GitHub", name: "Dokploy/dokploy", releaseFeedUrl: null },
      update: { releaseFeedUrl: null },
    });
    const match = { itemId: item.id, reason: "trait:always", score: 0.4, repoIds: [] };
    const [picked, other, late] = await Promise.all(
      ["picked", "other", "late"].map(async (tag) => {
        const { id } = await db.org.create({ data: { name: `retired-${tag}-${suffix}` } });
        orgs.push(id);
        // "late" picked the tool after the release was matched to everyone.
        if (tag !== "late")
          await withOrg(db, id).itemMatch.create({ data: { orgId: id, ...match } });
        return id;
      })
    );
    const pick = async (orgId: string) => {
      const { id: repoId } = await withOrg(db, orgId).repo.create({
        data: { orgId, name: "tools", source: "manual", included: true },
      });
      await withOrg(db, orgId).dependency.create({
        data: { orgId, repoId, packageId, installedVersion: "*", direct: true },
      });
      return repoId;
    };
    const repoId = await pick(picked);
    const lateRepoId = await pick(late);

    await syncCuratedSources(db, new Map());
    const read = (orgId: string) =>
      withOrg(db, orgId).itemMatch.findFirstOrThrow({
        where: { itemId: item.id },
        select: { reason: true, repoIds: true },
      });
    expect(await read(picked)).toEqual({
      reason: expect.stringMatching(/^release:/),
      repoIds: [repoId],
    });
    expect((await read(late)).repoIds).toEqual([lateRepoId]);
    expect(await read(other)).toEqual({ reason: "trait:always", repoIds: [] });
  });

  it("stops the changelog and keeps the release feed for whoever picked the tool", async () => {
    for (const [address, kind] of [
      [changelog, "changelog_md"],
      [feed, "rss"],
    ] as const) {
      const row = { kind, name: "old", keywords: ["always"], enabled: true };
      await db.source.upsert({
        where: { url: address },
        create: { url: address, ...row },
        update: row,
      });
    }
    await syncCuratedSources(db, new Map());
    const read = (address: string) =>
      db.source.findUniqueOrThrow({
        where: { url: address },
        select: { enabled: true, keywords: true, kind: true },
      });
    expect(await read(changelog)).toMatchObject({ enabled: false, keywords: [] });
    expect(await read(feed)).toEqual({ enabled: true, keywords: [], kind: "github_releases" });
    expect(CURATED_SOURCES.filter((s) => s.traits.includes("always"))).toEqual([]);
  });
});
