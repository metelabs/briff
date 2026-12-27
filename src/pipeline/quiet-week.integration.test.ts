import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";
import { firstBulletinKey } from "@/lib/scan/follow-up";

import { QUIET_WEEK } from "./bulletin-model";

vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => ({ host: "smtp.example.com" }),
  sendMail: async () => ({ status: "sent", messageId: "m" }),
}));

const { scheduleFirstBulletin } = await import("./first-bulletin");
const { quietSummary } = await import("./quiet-week");
const { writeBulletins } = await import("./weekly");

describe("quietSummary", () => {
  it("says what was checked, what was not and what is still open", () => {
    expect(quietSummary({ checked: 1, unseen: [], openAdvisories: 0, serious: 0 })).toBe(
      "A quiet week: no new security advisory and no release that needs you in the 1 repo Briff checked."
    );
    const text = quietSummary({
      checked: 5,
      unseen: ["a", "b", "c", "d"],
      openAdvisories: 2,
      serious: 1,
    });
    expect(text).toContain("the 5 repos Briff checked.");
    expect(text).toContain("Not covered, as there is no recent scan: a, b, c and 1 more.");
    expect(text).toContain(
      "2 older advisories are still open, 1 of them critical or high; Alerts lists the fixes."
    );
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("a week with nothing to report", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const suffix = crypto.randomUUID().slice(0, 8);
  const userId = `quiet-${suffix}`;
  const now = new Date("2026-12-28T04:00:00Z");
  let orgId = "";
  let repoId = "";
  let sourceId = "";

  // The Monday run's code for this org alone: other test files leave orgs behind.
  const only = () =>
    db.$extends({
      query: {
        org: {
          findMany: ({ args, query }) => query({ ...args, where: { id: orgId } }),
        },
      },
    }) as unknown as PrismaClient;
  const monday = async () =>
    (
      await writeBulletins(
        { db: only(), log, jobId: "j", payload: {}, heartbeat: async () => {} },
        undefined,
        now
      )
    ).counts;
  const bulletins = () => withOrg(db, orgId).bulletin.findMany({ include: { items: true } });
  const mails = () =>
    db.job.findMany({
      where: { type: "member-mail", payload: { path: ["orgId"], equals: orgId } },
    });

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url ?? "");
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("BETTER_AUTH_URL", "https://briff.example.com");
    vi.stubEnv("BRIFF_LLM_FAKE", "true");
    resetEnvCache();
    orgId = (await db.org.create({ data: { name: `quiet-${suffix}` } })).id;
    await db.user.create({
      data: { id: userId, name: "Q", email: `${userId}@example.com`, emailVerified: true },
    });
    const scoped = withOrg(db, orgId);
    await scoped.orgMember.create({ data: { orgId, userId, role: "owner" } });
    const stream = await scoped.bulletinStream.create({
      data: { orgId, name: "Weekly", slug: "weekly" },
    });
    repoId = (
      await scoped.repo.create({
        data: {
          orgId,
          name: "acme/shop",
          source: "github",
          included: true,
          lastScannedAt: new Date("2026-12-10T04:00:00Z"),
        },
      })
    ).id;
    await scoped.streamRepo.create({ data: { orgId, streamId: stream.id, repoId } });
    sourceId = (
      await db.source.create({
        data: { kind: "rss", url: `https://example.com/${suffix}`, name: "Vendor" },
      })
    ).id;
  });

  afterAll(async () => {
    await db.job.deleteMany({ where: { id: { in: (await mails()).map((j) => j.id) } } });
    await db.org.deleteMany({ where: { id: orgId } });
    await db.source.deleteMany({ where: { id: sourceId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("writes nothing while no repo has a current scan", async () => {
    expect(await monday()).toMatchObject({ quiet: 0, empty: 1 });
  });

  it("writes nothing while an item for the repos was never triaged", async () => {
    await withOrg(db, orgId).repo.updateMany({ data: { lastScannedAt: now } });
    const item = await db.item.create({
      data: {
        sourceId,
        title: "acme 2.0.0",
        url: "https://example.com/i",
        contentHash: `quiet-${suffix}`,
        createdAt: new Date("2026-12-27T04:00:00Z"),
        publishedAt: new Date("2026-12-27T03:00:00Z"),
      },
    });
    await withOrg(db, orgId).itemMatch.create({
      data: { orgId, itemId: item.id, repoIds: [repoId], reason: "release:acme", score: 1 },
    });
    expect(await monday()).toMatchObject({ quiet: 0, empty: 1 });
    expect(await bulletins()).toEqual([]);
    await db.item.delete({ where: { id: item.id } });
  });

  it("is written by the Monday run only", async () => {
    const res = await writeBulletins(
      { db, log, jobId: "j", payload: {}, heartbeat: async () => {} },
      orgId,
      now
    );
    expect(res.counts).toMatchObject({ quiet: 0, empty: 1 });
  });

  it("writes and mails one short edition, without the model", async () => {
    expect(await monday()).toMatchObject({ quiet: 1, emailsQueued: 1, synthesisRequests: 0 });
    const [edition, ...others] = await bulletins();
    expect(others).toEqual([]);
    expect(edition).toMatchObject({
      model: QUIET_WEEK,
      subject: "Briff · Weekly · W53: nothing new",
      items: [],
    });
    expect(edition.summary).toContain("the 1 repo Briff checked");
    const [mail] = await mails();
    expect(JSON.stringify(mail.payload)).toContain("A quiet week: no new security advisory");
    expect(JSON.stringify(mail.payload)).toContain("Nothing new this week.");
    expect(JSON.stringify(mail.payload)).not.toContain("Nothing needs your attention");

    // A rerun in the same week sends nothing, but lists and counts a minor release triaged since.
    const item = await db.item.create({
      data: {
        sourceId,
        title: "acme 2.0.1",
        url: "https://example.com/minor",
        contentHash: `quiet-minor-${suffix}`,
        publishedAt: new Date("2026-12-27T03:00:00Z"),
        triage: {
          create: {
            bucket: "minor",
            packages: [],
            model: "m",
            promptVersion: "p",
            createdAt: new Date("2026-12-27T05:00:00Z"),
          },
        },
      },
    });
    await withOrg(db, orgId).itemMatch.create({
      data: { orgId, itemId: item.id, repoIds: [repoId], reason: "release:acme", score: 1 },
    });
    expect(await monday()).toMatchObject({ quiet: 0, unchanged: 1, emailsQueued: 0 });
    expect(await mails()).toHaveLength(1);
    const [again] = await bulletins();
    expect(again.minorCount).toBe(1);
    expect(again.items.map((i) => i.itemId)).toEqual([item.id]);
  });

  it("still lets the org's first edition with news come right after a scan", async () => {
    // An attempt before the quiet week found nothing; it does not use up the next one.
    await db.job.create({
      data: { type: "first-bulletin", dedupeKey: firstBulletinKey(orgId), status: "succeeded" },
    });
    const tuesday = new Date("2026-12-29T10:00:00Z");
    await scheduleFirstBulletin(db, orgId, tuesday);
    await scheduleFirstBulletin(db, orgId, tuesday);
    const key = { dedupeKey: { startsWith: firstBulletinKey(orgId) } };
    expect(await db.job.count({ where: key })).toBe(2);
    await db.job.deleteMany({ where: key });
  });
});
