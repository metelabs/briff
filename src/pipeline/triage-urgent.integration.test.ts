import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { resetEnvCache } from "@/lib/env";

import { storeUrgent, type UrgentTriage } from "./triage-urgent";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("storing urgent triage rows with their mail", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const saved = { ...process.env };
  const tag = `urgent-${Date.now().toString(36)}`;
  let orgId = "";
  let sourceId = "";
  let urgent: UrgentTriage[] = [];

  const jobs = () =>
    db.job.findMany({
      where: { type: "member-mail", payload: { path: ["orgId"], equals: orgId } },
    });
  const rows = () =>
    db.itemTriage.count({ where: { itemId: { in: urgent.map((u) => u.item.itemId) } } });

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://app.example.com",
      NODE_ENV: "test",
    });
    resetEnvCache();
    orgId = (await db.org.create({ data: { name: tag } })).id;
    const scoped = withOrg(db, orgId);
    for (const n of [1, 2]) {
      const id = `${tag}-${n}`;
      await db.user.create({
        data: { id, name: id, email: `${id}@example.com`, emailVerified: true },
      });
      await scoped.orgMember.create({ data: { orgId, userId: id } });
    }
    const repo = await scoped.repo.create({
      data: { orgId, name: "acme/shop", source: "local", included: true },
    });
    const source = await db.source.create({
      data: { kind: "rss", url: `https://example.com/${tag}`, name: "Vendor" },
    });
    sourceId = source.id;
    const item = await db.item.create({
      data: { sourceId, title: "Fix out", url: "https://example.com/a", contentHash: tag },
    });
    await scoped.itemMatch.create({
      data: { orgId, itemId: item.id, repoIds: [repo.id], reason: "release:x", score: 1 },
    });
    urgent = [
      {
        row: { itemId: item.id, bucket: "security", reason: "r", model: "m", promptVersion: "p" },
        item: {
          itemId: item.id,
          title: item.title,
          url: item.url,
          sourceName: "Vendor",
          bucket: "security",
          reason: "r",
        },
      },
    ];
  });

  afterAll(async () => {
    await db.job.deleteMany({ where: { id: { in: (await jobs()).map((j) => j.id) } } });
    await db.source.deleteMany({ where: { id: sourceId } });
    await db.org.deleteMany({ where: { id: orgId } });
    await db.user.deleteMany({ where: { id: { startsWith: tag } } });
    await db.$disconnect();
    process.env = saved;
    resetEnvCache();
  });

  it("leaves the item untriaged when its mail cannot be queued", async () => {
    await expect(storeUrgent(db, [{ id: orgId }], urgent, new Date(Number.NaN))).rejects.toThrow();
    expect(await rows()).toBe(0);
    expect(await jobs()).toEqual([]);
  });

  it("queues one mail per member, due now, and only once per item", async () => {
    expect(await storeUrgent(db, [{ id: orgId }], urgent)).toEqual({ triaged: 1, mails: 2 });
    const queued = await jobs();
    expect(queued.map((j) => (j.payload as { userId: string }).userId).sort()).toEqual([
      `${tag}-1`,
      `${tag}-2`,
    ]);
    expect(queued.every((j) => j.runAfter.getTime() <= Date.now())).toBe(true);
    expect(await storeUrgent(db, [{ id: orgId }], urgent)).toEqual({ triaged: 0, mails: 0 });
    expect(await jobs()).toHaveLength(2);
  });
});
