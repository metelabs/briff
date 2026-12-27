import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { log } from "@/lib/log";

import type { MailMessage, MailResult } from "./mailer";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

const relay = vi.hoisted(() => ({
  sent: [] as MailMessage[],
  answer: { status: "sent", messageId: "m" } as MailResult,
}));
vi.mock("./mailer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./mailer")>()),
  sendMail: async (message: MailMessage) => {
    relay.sent.push(message);
    return relay.answer;
  },
}));

const { memberMail, queueMemberMail, retryTime } = await import("./member-mail");

describe.skipIf(!url)("member-mail job against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const userId = `member-mail-${Date.now().toString(36)}`;
  const mail = { subject: "s", html: "<p>acme/shop</p>", text: "acme/shop" };
  const headers = { "List-Unsubscribe": "<https://app.example.com/u>" };
  let orgId = "";

  const jobs = () =>
    db.job.findMany({
      where: { type: "member-mail", payload: { path: ["orgId"], equals: orgId } },
    });
  async function queued(
    kind: "bulletin" | "security",
    bulletin?: { id: string; inputHash: string }
  ) {
    await queueMemberMail(
      db,
      [{ orgId, userId, kind, mail: { ...mail, headers }, bulletin }],
      retryTime()
    );
    const [job] = await jobs();
    const attempt = (n: number) =>
      memberMail({
        db,
        log,
        jobId: job.id,
        payload: job.payload,
        heartbeat: async () => {},
        attempt: n,
        maxAttempts: job.maxAttempts,
      });
    return { job, attempt };
  }

  beforeAll(async () => {
    await db.user.create({
      data: { id: userId, name: "Ada", email: `${userId}@example.com`, emailVerified: true },
    });
    orgId = (await db.org.create({ data: { name: userId } })).id;
    await withOrg(db, orgId).orgMember.create({ data: { orgId, userId } });
  });

  beforeEach(async () => {
    relay.sent.length = 0;
    relay.answer = { status: "sent", messageId: "m" };
    await db.job.deleteMany({ where: { id: { in: (await jobs()).map((j) => j.id) } } });
  });

  afterAll(async () => {
    await db.job.deleteMany({ where: { id: { in: (await jobs()).map((j) => j.id) } } });
    await db.org.deleteMany({ where: { id: orgId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  });

  it("sends the stored mail to the member's current address and forgets its text", async () => {
    const { job, attempt } = await queued("security");
    expect(job.runAfter.getTime()).toBeGreaterThan(Date.now());
    expect((await attempt(1)).counts).toEqual({ sent: 1 });
    expect(relay.sent).toEqual([{ to: `${userId}@example.com`, ...mail, headers }]);
    expect((await jobs())[0].payload).toEqual({ orgId, userId, kind: "security" });
  });

  it("throws until the last attempt, which also forgets the text", async () => {
    relay.answer = { status: "failed", error: "421 try later" };
    const { job, attempt } = await queued("security");
    await expect(attempt(1)).rejects.toThrow("421 try later");
    expect((await jobs())[0].payload).toEqual(job.payload);
    await expect(attempt(job.maxAttempts)).rejects.toThrow("421 try later");
    expect((await jobs())[0].payload).toEqual({ orgId, userId, kind: "security" });
  });

  it("ends quietly when the address itself is refused", async () => {
    relay.answer = { status: "failed", error: "550 no such user", permanent: true };
    const { attempt } = await queued("security");
    expect((await attempt(1)).counts).toEqual({ refused: 1 });
  });

  it("sends no bulletin to a member who unsubscribed meanwhile", async () => {
    const { attempt } = await queued("bulletin");
    await withOrg(db, orgId).orgMember.updateMany({ data: { bulletinEmail: false } });
    expect((await attempt(1)).counts).toEqual({ skipped: 1 });
    expect(relay.sent).toEqual([]);
  });

  it("gives a bulletin nobody had received its send date, or the failed status", async () => {
    const scoped = withOrg(db, orgId);
    await scoped.orgMember.updateMany({ data: { bulletinEmail: true } });
    const { id } = await scoped.bulletin.create({
      data: {
        orgId,
        weekStart: new Date("2026-12-21T00:00:00Z"),
        subject: "s",
        summary: "s",
        inputHash: "h",
        model: "m",
        promptVersion: "p",
        emailStatus: "sent",
      },
    });
    const stored = () =>
      scoped.bulletin.findFirstOrThrow({
        where: { id },
        select: { emailStatus: true, emailSentAt: true },
      });

    relay.answer = { status: "failed", error: "421 try later" };
    const failing = await queued("bulletin", { id, inputHash: "h" });
    await db.job.update({ where: { id: failing.job.id }, data: { status: "running" } });
    await expect(failing.attempt(1)).rejects.toThrow();
    expect(await stored()).toEqual({ emailStatus: "sent", emailSentAt: null });
    await expect(failing.attempt(failing.job.maxAttempts)).rejects.toThrow();
    expect(await stored()).toEqual({ emailStatus: "failed", emailSentAt: null });

    await scoped.bulletin.updateMany({ where: { id }, data: { emailStatus: "sent" } });
    await db.job.deleteMany({ where: { id: failing.job.id } });
    relay.answer = { status: "sent", messageId: "m" };
    await (await queued("bulletin", { id, inputHash: "h" })).attempt(1);
    expect((await stored()).emailSentAt).not.toBeNull();

    relay.sent.length = 0;
    await db.job.deleteMany({ where: { id: { in: (await jobs()).map((j) => j.id) } } });
    const old = await queued("bulletin", { id, inputHash: "previous edition" });
    expect((await old.attempt(1)).counts).toEqual({ superseded: 1 });
    expect(relay.sent).toEqual([]);
  });
});
