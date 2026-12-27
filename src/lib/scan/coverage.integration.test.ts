import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import type { MailMessage } from "@/lib/email/mailer";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

const relay = vi.hoisted(() => ({ sent: [] as MailMessage[], up: true }));
vi.mock("@/lib/email/mailer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/mailer")>()),
  smtpConfig: () => ({ host: "h", port: 587, user: "u", pass: "p", from: "f@example.com" }),
  sendMail: async (message: MailMessage) => {
    if (!relay.up) return { status: "failed", error: "421" };
    relay.sent.push(message);
    return { status: "sent", messageId: "m" };
  },
}));

const { notifyScanGaps } = await import("./coverage");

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

  it("tells the members once about each repo that is no longer scanned", async () => {
    relay.up = false;
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 2, sent: 0 });
    relay.up = true;
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 2, sent: 1 });
    const [mail] = relay.sent;
    expect(mail.text).toContain("acme/old: last scan");
    expect(mail.text).toContain("acme/partial: 1 file could not be read");
    for (const other of ["acme/fresh", "acme/unused", "by hand"])
      expect(mail.text).not.toContain(other);
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 0, sent: 0 });
    expect(relay.sent).toHaveLength(1);
  });

  it("reports a repo again after it was scanned in between", async () => {
    await withOrg(db, orgId).repo.updateMany({
      where: { name: "acme/old" },
      data: { scanGapNotifiedAt: null, lastScannedAt: daysAgo(10) },
    });
    expect(await notifyScanGaps(db, orgId, log, now)).toMatchObject({ gaps: 1, sent: 1 });
  });
});
