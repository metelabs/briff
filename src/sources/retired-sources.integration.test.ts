import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";

import { syncCuratedSources } from "./catalog";
import { CURATED_SOURCES, RETIRED_SOURCES } from "./curated";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("feeds that went to every org", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const changelog = RETIRED_SOURCES.disabled[0];
  const feed = RETIRED_SOURCES.toolFeeds[0].url;

  afterAll(async () => {
    await db.source.deleteMany({ where: { url: { in: [changelog, feed] } } });
    await db.$disconnect();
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
