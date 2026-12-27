import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";
import { backfillMatches } from "@/lib/match/rematch";
import { claimNextJob, enqueueJob } from "@/lib/jobs/queue";
import { firstBulletinKey } from "@/lib/scan/follow-up";
import { orgSecurityScanKey, scanSecurityScanKey } from "@/security/plan";

vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => null,
  sendMail: async () => ({ status: "skipped", reason: "test" }),
}));

const { firstBulletin, scheduleFirstBulletin } = await import("./first-bulletin");
const { triageItemsOf } = await import("./triage");

const url = process.env.TEST_DATABASE_URL;
const DAY = 86_400_000;
const TUESDAY = new Date("2026-12-29T10:00:00Z");

describe.skipIf(!url)("first edition after the first scan", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const suffix = crypto.randomUUID().slice(0, 8);
  const saved = { ...process.env };
  let orgId = "";
  let otherOrg = "";
  let streamId = "";
  let packageId = "";
  let sourceId = "";
  const repoIds: string[] = [];

  async function repo(name: string): Promise<string> {
    const { id } = await withOrg(db, orgId).repo.create({
      data: { orgId, name, source: "github", included: true },
    });
    await withOrg(db, orgId).dependency.create({
      data: { orgId, repoId: id, packageId, installedVersion: "2.0.0", direct: true },
    });
    repoIds.push(id);
    return id;
  }

  const jobs = () =>
    db.job.findMany({
      where: { dedupeKey: firstBulletinKey(orgId) },
      orderBy: { createdAt: "asc" },
    });
  const run = (attempt = 1) =>
    firstBulletin({
      db,
      log,
      payload: { orgId },
      attempt,
      maxAttempts: 5,
      heartbeat: async () => {},
    } as unknown as Parameters<typeof firstBulletin>[0]);

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
      BRIFF_LLM_FAKE: "true",
      NODE_ENV: "test",
    });
    resetEnvCache();
    orgId = (await db.org.create({ data: { name: `first-${suffix}` } })).id;
    otherOrg = (await db.org.create({ data: { name: `first-other-${suffix}` } })).id;
    const feed = `https://github.com/first-${suffix}/ui/releases.atom`;
    packageId = (
      await db.package.create({
        data: { ecosystem: "npm", name: `acme-ui-${suffix}`, releaseFeedUrl: feed },
      })
    ).id;
    sourceId = (
      await db.source.create({
        data: { kind: "github_releases", url: feed, name: "acme ui releases" },
      })
    ).id;
    for (const [version, age] of [
      ["3.0.0", 3],
      ["2.9.0", 10],
    ] as const) {
      const item = await db.item.create({
        data: {
          sourceId,
          title: `acme-ui-${suffix} ${version}`,
          url: `https://github.com/first-${suffix}/ui/releases/tag/${version}`,
          rawText: "Breaking: drops an old API.",
          contentHash: `first-${version}-${suffix}`,
          publishedAt: new Date(Date.now() - age * DAY),
        },
      });
      // Triaged for someone else days ago: a new org still gets it.
      await db.itemTriage.create({
        data: {
          itemId: item.id,
          bucket: "breaking_or_feature",
          packages: [],
          model: "m",
          promptVersion: "p",
          createdAt: new Date(Date.now() - 2 * DAY),
        },
      });
    }
    streamId = (
      await withOrg(db, orgId).bulletinStream.create({
        data: { orgId, name: "Weekly", slug: `weekly-first-${suffix}` },
      })
    ).id;
  });

  afterAll(async () => {
    await db.job.deleteMany({ where: { dedupeKey: firstBulletinKey(orgId) } });
    await db.org.deleteMany({ where: { id: { in: [orgId, otherOrg] } } });
    await db.source.deleteMany({ where: { id: sourceId } });
    await db.package.deleteMany({ where: { id: packageId } });
    await db.$disconnect();
    process.env = saved;
    resetEnvCache();
  });

  it("matches last week's items to a repo connected today, for that org only", async () => {
    const first = await repo("garden.example");
    expect(await backfillMatches(db, orgId, new Map())).toMatchObject({ created: 1 });
    const matches = () =>
      withOrg(db, orgId).itemMatch.findMany({
        where: { item: { sourceId } },
        select: { repoIds: true, item: { select: { title: true } } },
      });
    expect(await matches()).toEqual([
      { repoIds: [first], item: { title: `acme-ui-${suffix} 3.0.0` } },
    ]);
    expect(await withOrg(db, otherOrg).itemMatch.count()).toBe(0);

    const second = await repo("bakery.example");
    expect((await backfillMatches(db, orgId, new Map())).updated).toBe(1);
    expect((await matches())[0].repoIds).toEqual([first, second]);
    expect(await backfillMatches(db, orgId, new Map())).toEqual({ created: 0, updated: 0 });
  });

  it("queues nothing before a stream has repos, nor right before the Monday run", async () => {
    await scheduleFirstBulletin(db, orgId, TUESDAY);
    expect(await jobs()).toHaveLength(0);
    for (const repoId of repoIds)
      await withOrg(db, orgId).streamRepo.create({ data: { orgId, streamId, repoId } });
    await scheduleFirstBulletin(db, orgId, new Date("2026-12-28T01:00:00Z"));
    expect(await jobs()).toHaveLength(0);
  });

  it("is queued once ever and writes an edition with the week's items", async () => {
    await Promise.all([1, 2, 3].map(() => scheduleFirstBulletin(db, orgId, TUESDAY)));
    const [job, ...rest] = await jobs();
    expect(rest).toHaveLength(0);
    expect(job).toMatchObject({ type: "first-bulletin", payload: { orgId } });

    // Not before the org's first security scan is through, whose findings it names.
    await db.job.update({ where: { id: job.id }, data: { runAfter: new Date(0) } });
    // A collect another test file left running would hold it back too.
    await db.job.updateMany({
      where: { type: "collect-sources", status: "running" },
      data: { status: "succeeded" },
    });
    const claimed = async () => {
      const ids: string[] = [];
      for (let next = await claimNextJob(db, "w-first", "model"); next;) {
        ids.push(next.id);
        next = await claimNextJob(db, "w-first", "model");
      }
      return ids;
    };
    for (const dedupeKey of [scanSecurityScanKey(orgId), orgSecurityScanKey(orgId)]) {
      await enqueueJob(db, "security-scan", {
        dedupeKey,
        runAfter: new Date(Date.now() + DAY),
      });
      expect(await claimed()).not.toContain(job.id);
      await db.job.deleteMany({ where: { dedupeKey } });
    }
    expect(await claimed()).toContain(job.id);

    // A row stamped by a database clock running ahead still belongs to the edition.
    const setTriagedAt = (createdAt: Date) =>
      db.itemTriage.updateMany({ where: { item: { sourceId } }, data: { createdAt } });
    await setTriagedAt(new Date(Date.now() + 5_000));
    expect((await run()).counts).toMatchObject({ orgs: 1, generated: 1 });
    expect(await withOrg(db, orgId).bulletinItem.count()).toBe(1);
    const bulletins = await withOrg(db, orgId).bulletin.findMany({
      select: { items: { select: { itemId: true } } },
    });
    expect(bulletins).toHaveLength(1);
    expect(bulletins[0].items).toHaveLength(1);
    // A retry finds this week's edition unchanged.
    expect((await run(2)).counts).toMatchObject({ generated: 0, unchanged: 1 });
    // A job only starting now finds the week's edition written by the Monday run.
    expect((await run()).counts).toEqual({ skipped: 1 });

    // An item the queued triage-items has not got to yet: the job triages it itself.
    await withOrg(db, orgId).bulletin.deleteMany({});
    await db.itemTriage.deleteMany({ where: { item: { sourceId } } });
    // Not one a collect still running added, which is matched to some orgs only.
    const collect = await db.job.create({
      data: { type: "collect-sources", dedupeKey: `c-${suffix}`, payload: {}, status: "running" },
    });
    await db.run.create({
      data: {
        jobId: collect.id,
        jobType: "collect-sources",
        startedAt: new Date(Date.now() - DAY),
      },
    });
    const context = { db, log, payload: {}, heartbeat: async () => {} } as unknown as Parameters<
      typeof triageItemsOf
    >[0];
    expect((await triageItemsOf(context, orgId)).counts?.candidates).toBe(0);
    await db.run.deleteMany({ where: { jobId: collect.id } });
    await db.job.delete({ where: { id: collect.id } });
    expect((await run()).counts).toMatchObject({ generated: 1 });
    expect(await withOrg(db, orgId).bulletinItem.count()).toBe(1);

    await db.job.update({ where: { id: job.id }, data: { status: "succeeded" } });
    await withOrg(db, orgId).bulletin.deleteMany({});
    await scheduleFirstBulletin(db, orgId, TUESDAY);
    expect(await jobs()).toHaveLength(1);
  });

  it("leaves an org alone that already had bulletins", async () => {
    await withOrg(db, orgId).bulletin.create({
      data: {
        orgId,
        streamId,
        weekStart: new Date("2026-11-30T00:00:00Z"),
        periodStart: new Date("2026-11-23T00:00:00Z"),
        periodEnd: new Date("2026-11-30T00:00:00Z"),
        language: "en",
        model: "m",
        promptVersion: "p",
        subject: "s",
        summary: "",
        inputHash: "h",
      },
    });
    expect((await run()).counts).toEqual({ skipped: 1 });
  });
});
