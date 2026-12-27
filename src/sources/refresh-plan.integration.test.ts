import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";

import { packagesToRefresh, takeInTurns } from "./refresh-plan";

describe("takeInTurns", () => {
  const ids = (...names: string[]) => names.map((id) => ({ id }));

  it("gives a short list its place next to a long one, without repeats", () => {
    const long = ids("a1", "a2", "a3", "a4", "a5");
    expect(takeInTurns([long, ids("b1", "a1")], 4).map((p) => p.id)).toEqual([
      "a1",
      "b1",
      "a2",
      "a3",
    ]);
    expect(takeInTurns([], 4)).toEqual([]);
  });
});

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("packagesToRefresh against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const tag = `refresh-${Date.now().toString(36)}`;
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const orgIds: string[] = [];

  async function orgWith(name: string, packages: { name: string; latest?: string; at?: Date }[]) {
    const orgId = (await db.org.create({ data: { name: `${tag}-${name}` } })).id;
    orgIds.push(orgId);
    const scoped = withOrg(db, orgId);
    const repo = await scoped.repo.create({
      data: { orgId, name, source: "local", included: true },
    });
    for (const p of packages) {
      const pkg = await db.package.create({
        data: {
          ecosystem: "npm",
          name: `${tag}-${p.name}`,
          latestVersion: p.latest,
          lastRefreshedAt: p.at,
        },
      });
      await scoped.dependency.create({
        data: {
          orgId,
          repoId: repo.id,
          packageId: pkg.id,
          installedVersion: "1.0.0",
          direct: true,
        },
      });
    }
  }
  const mine = async () =>
    (await packagesToRefresh(db, now, 100_000, 50_000))
      .filter((p) => p.name.startsWith(tag))
      .map((p) => p.name.slice(tag.length + 1));

  beforeAll(async () => {
    await orgWith("many", [
      ...Array.from({ length: 6 }, (_, i) => ({ name: `made-up-${i}` })),
      { name: "asked-yesterday", at: ago(1) },
      { name: "asked-last-week", at: ago(8) },
    ]);
    await orgWith("few", [
      { name: "new" },
      { name: "known-due", latest: "2.0.0", at: ago(1) },
      { name: "known-fresh", latest: "2.0.0", at: ago(0.1) },
    ]);
  });

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: { in: orgIds } } });
    await db.package.deleteMany({ where: { name: { startsWith: tag } } });
    await db.$disconnect();
  });

  it("asks weekly about names the registry does not have, daily about the others", async () => {
    const names = await mine();
    expect(names).toContain("known-due");
    expect(names).toContain("asked-last-week");
    expect(names).not.toContain("asked-yesterday");
    expect(names).not.toContain("known-fresh");
  });

  it("puts a small org's new package among the first, however many another org has", async () => {
    expect((await mine()).indexOf("new")).toBeLessThan((await db.org.count()) + 1);
  });

  it("lets another org go first in the next hour", async () => {
    const firsts = new Set<string>();
    for (let hour = 0; hour < 48; hour++) {
      const at = new Date(now.getTime() + hour * 3_600_000);
      const [first] = await packagesToRefresh(db, at, 1, 0);
      firsts.add(first.name);
    }
    expect(firsts.size).toBeGreaterThan(1);
  });
});
