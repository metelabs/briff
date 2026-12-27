import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { scanSecurityScanKey } from "@/security/plan";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

const session = vi.hoisted(() => ({ orgId: "" }));
const testDb = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/auth/session", () => ({
  requireOrgContext: async () => ({ userId: "u", email: "u@example.com", name: "u", ...session }),
}));
vi.mock("@/lib/db/client", () => ({ getDb: () => testDb.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { saveStreamReposAction } = await import("./actions");

describe.skipIf(!url)("saveStreamReposAction against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  testDb.client = db;
  let orgId = "";

  beforeAll(async () => {
    orgId = (await db.org.create({ data: { name: `streams-${Date.now().toString(36)}` } })).id;
    session.orgId = orgId;
  });

  afterAll(async () => {
    await db.job.deleteMany({ where: { dedupeKey: scanSecurityScanKey(orgId) } });
    await db.org.deleteMany({ where: { id: orgId } });
    await db.$disconnect();
  });

  it("includes the picked repos and checks the org's versions right away", async () => {
    const scoped = withOrg(db, orgId);
    const repo = await scoped.repo.create({ data: { orgId, name: "shop", source: "local" } });
    const stream = await scoped.bulletinStream.create({ data: { orgId, name: "A", slug: "a" } });
    const form = new FormData();
    form.set("streamId", stream.id);
    form.append("repoId", repo.id);
    expect(await saveStreamReposAction({ ok: true, message: null }, form)).toMatchObject({
      ok: true,
    });
    expect((await scoped.repo.findFirst({ where: { id: repo.id } }))?.included).toBe(true);
    const jobs = await db.job.findMany({ where: { dedupeKey: scanSecurityScanKey(orgId) } });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ type: "security-scan", payload: { orgId } });
    expect(jobs[0].runAfter.getTime()).toBeLessThanOrEqual(Date.now());
  });
});
