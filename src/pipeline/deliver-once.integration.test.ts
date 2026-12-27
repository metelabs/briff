import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { resetEnvCache } from "@/lib/env";
import { JobLockLostError } from "@/lib/jobs/queue";
import { log } from "@/lib/log";

const sent: string[] = [];
vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => ({ host: "smtp.example.com" }),
  sendMail: async (message: { to: string }) => {
    sent.push(message.to);
    return { status: "sent", messageId: "m" };
  },
}));

const { deliverBulletin } = await import("./deliver");
const { memberMail } = await import("@/lib/email/member-mail");
const { weeklyBulletin } = await import("./weekly");

const url = process.env.TEST_DATABASE_URL;

// The stale-lock check runs beside a bulletin run, so a second worker can pick the same job up.
describe.skipIf(!url)("bulletin delivery happens once", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const suffix = crypto.randomUUID().slice(0, 8);
  const userIds = ["a", "b"].map((tag) => `beat-${tag}-${suffix}`);
  const lost = async () => {
    throw new JobLockLostError("j");
  };
  let orgId = "";
  let bulletinId = "";

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url ?? "");
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("BETTER_AUTH_URL", "https://briff.example.com");
    vi.stubEnv("BRIFF_LLM_FAKE", "true");
    resetEnvCache();
    orgId = (await db.org.create({ data: { name: `beat-${suffix}` } })).id;
    for (const id of userIds) {
      await db.user.create({
        data: { id, name: id, email: `${id}@example.com`, emailVerified: true },
      });
      await withOrg(db, orgId).orgMember.create({ data: { orgId, userId: id, role: "owner" } });
    }
    const day = new Date("2026-11-30T00:00:00Z");
    bulletinId = (
      await withOrg(db, orgId).bulletin.create({
        data: {
          orgId,
          weekStart: day,
          periodStart: day,
          periodEnd: day,
          language: "en",
          model: "m",
          promptVersion: "p",
          subject: "s",
          summary: "",
          inputHash: "h",
        },
      })
    ).id;
  });

  afterAll(async () => {
    await db.job.deleteMany({ where: { id: { in: (await mailJobs()).map((j) => j.id) } } });
    await db.org.deleteMany({ where: { id: orgId } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  const mailJobs = () =>
    db.job.findMany({
      where: { type: "member-mail", payload: { path: ["orgId"], equals: orgId } },
    });
  const stored = () =>
    withOrg(db, orgId).bulletin.findFirstOrThrow({
      where: { id: bulletinId },
      select: { emailStatus: true, emailSentAt: true },
    });

  it("queues each member's mail once, however many workers deliver the bulletin", async () => {
    const runs = await Promise.all(
      [1, 2, 3].map(() => deliverBulletin(db, orgId, bulletinId, log))
    );
    expect(runs.map((r) => r.emailsQueued).sort()).toEqual([0, 0, 2]);
    const jobs = await mailJobs();
    expect(jobs.map((j) => (j.payload as { userId: string }).userId).sort()).toEqual(userIds);
    // Nothing is sent by the bulletin run itself; the send date comes with the first mail.
    expect(sent).toEqual([]);
    expect(await stored()).toEqual({ emailStatus: "sent", emailSentAt: null });

    for (const job of jobs)
      await memberMail({ db, log, jobId: job.id, payload: job.payload, heartbeat: async () => {} });
    expect([...sent].sort()).toEqual(userIds.map((id) => `${id}@example.com`));
    expect((await stored()).emailSentAt).not.toBeNull();
    expect((await deliverBulletin(db, orgId, bulletinId, log)).emailsQueued).toBe(0);
  });

  it("stops the run between bulletins once another worker holds the job", async () => {
    await expect(
      weeklyBulletin({ db, log, jobId: "j", payload: {}, heartbeat: lost })
    ).rejects.toThrow(JobLockLostError);
  });
});
