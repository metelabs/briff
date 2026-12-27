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

const { memberMail, queueMemberMail } = await import("./member-mail");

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
  async function queued(kind: "bulletin" | "security") {
    await queueMemberMail(db, [{ orgId, userId, kind, mail: { ...mail, headers } }]);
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
});
