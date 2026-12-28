import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import type { MailMessage } from "@/lib/email/mailer";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

const relay = vi.hoisted(() => ({
  sent: [] as MailMessage[],
  up: true,
  /** Stands in for a scan that finishes while the mail goes out. */
  during: null as null | (() => Promise<unknown>),
}));
vi.mock("@/lib/email/mailer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/mailer")>()),
  smtpConfig: () => ({ host: "h", port: 587, user: "u", pass: "p", from: "f@example.com" }),
  sendMail: async (message: MailMessage) => {
    if (!relay.up) return { status: "failed", error: "421" };
    relay.sent.push(message);
    await relay.during?.();
    return { status: "sent", messageId: "m" };
  },
}));

const { notifyScanGaps, scanCheck } = await import("./coverage");
const { ingestScan } = await import("./ingest");

describe.skipIf(!url)("scan gap notices against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const saved = { ...process.env };
  const id = `gap-${Date.now().toString(36)}`;
  const now = new Date();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
  let orgId = "";

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://app.example.com",
      NODE_ENV: "test",
    });
    resetEnvCache();
    await db.user.create({
      data: { id, name: "Ada", email: `${id}@example.com`, emailVerified: true },
    });
    orgId = (await db.org.create({ data: { name: id } })).id;
    const scoped = withOrg(db, orgId);
    await scoped.orgMember.create({ data: { orgId, userId: id } });
    const repo = (name: string, over: object) => ({
      orgId,
      name,
      source: "local" as const,
      included: true,
      lastScannedAt: daysAgo(1),
      ...over,
    });
    await scoped.repo.createMany({
      data: [
        repo("acme/fresh", {}),
        repo("acme/old", { lastScannedAt: daysAgo(9) }),
        repo("acme/partial", { scanIssue: "1 file could not be read" }),
        repo("acme/unused", { lastScannedAt: daysAgo(90), included: false }),
        repo("by hand", { lastScannedAt: daysAgo(90), source: "manual" }),
      ],
    });
  });

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: orgId } });
    await db.user.deleteMany({ where: { id } });
    await db.$disconnect();
    process.env = saved;
    resetEnvCache();
  });

  it("tells the members once about each repo that is not fully scanned", async () => {
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 2, sent: 1 });
    const [mail] = relay.sent;
    expect(mail.text).toContain("acme/old: last scan");
    expect(mail.text).toContain("acme/partial: 1 file could not be read");
    for (const other of ["acme/fresh", "acme/unused", "by hand"])
      expect(mail.text).not.toContain(other);
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 0, sent: 0 });
    expect(relay.sent).toHaveLength(1);
  });

  it("tells once about a scanner that keeps uploading without a file it cannot read", async () => {
    const upload = (skippedFiles?: number) =>
      ingestScan(
        db,
        orgId,
        {
          source: "local",
          repos: [
            { name: "acme/cli", ecosystem: "npm", dependencies: [], runtimes: [], skippedFiles },
          ],
        },
        now
      );
    const stored = () => withOrg(db, orgId).repo.findFirstOrThrow({ where: { name: "acme/cli" } });
    await upload(2);
    expect((await stored()).scanIssue).toBe("2 files could not be read");
    await withOrg(db, orgId).repo.updateMany({
      where: { name: "acme/cli" },
      data: { included: true },
    });
    const before = relay.sent.length;
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 1, sent: 1 });
    await upload(2);
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 0 });
    expect(relay.sent).toHaveLength(before + 1);
    await upload();
    expect(await stored()).toMatchObject({ scanIssue: null, scanGapNotifiedAt: null });
  });

  it("reports a repo again after it was scanned in between", async () => {
    await withOrg(db, orgId).repo.updateMany({
      where: { name: "acme/old" },
      data: { scanGapNotifiedAt: null, lastScannedAt: daysAgo(10) },
    });
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 1, sent: 1 });
  });

  it("does not mark a repo that was scanned while the mail went out", async () => {
    const scoped = withOrg(db, orgId);
    const set = (data: object) => scoped.repo.updateMany({ where: { name: "acme/old" }, data });
    await set({ scanGapNotifiedAt: null, lastScannedAt: daysAgo(11) });
    relay.during = () => set({ scanGapNotifiedAt: null, lastScannedAt: now });
    await notifyScanGaps(db, orgId, log, now);
    relay.during = null;
    const repo = await scoped.repo.findFirstOrThrow({ where: { name: "acme/old" } });
    expect(repo.scanGapNotifiedAt).toBeNull();
  });

  it("leaves the notices to a follow-up after the rescans", async () => {
    const pending = {
      type: "scan-check",
      dedupeKey: "scan-check:notify",
      status: "pending" as const,
    };
    await db.job.deleteMany({ where: pending });
    const before = relay.sent.length;
    await scanCheck({ db, log, jobId: "j", payload: {}, heartbeat: async () => {} });
    const job = await db.job.findFirstOrThrow({ where: pending });
    expect(job.payload).toEqual({ notify: true });
    expect(job.runAfter.getTime()).toBeGreaterThan(Date.now() + 3 * 3_600_000);
    expect(relay.sent).toHaveLength(before);
    await db.job.deleteMany({ where: pending });
  });

  it("hands the notice to a retry job when nobody could be reached", async () => {
    await withOrg(db, orgId).repo.updateMany({
      where: { name: "acme/old" },
      data: { scanGapNotifiedAt: null, lastScannedAt: daysAgo(12) },
    });
    const retries = { type: "member-mail", payload: { path: ["orgId"], equals: orgId } };
    relay.up = false;
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 1, sent: 0 });
    relay.up = true;
    expect(await db.job.count({ where: retries })).toBe(1);
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 0 });
    await db.job.deleteMany({ where: retries });
  });
});
