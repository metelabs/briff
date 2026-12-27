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
const { weeklyBulletin } = await import("./weekly");

const url = process.env.TEST_DATABASE_URL;

// The stale-lock check runs beside a bulletin run, so a long one has to keep its lock alive.
describe.skipIf(!url)("bulletin runs keep their job's lock", () => {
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
    await db.org.deleteMany({ where: { id: orgId } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("beats before every mail and never stops between two members", async () => {
    const beat = vi.fn(lost);
    const counts = await deliverBulletin(db, orgId, bulletinId, log, beat);
    expect(beat).toHaveBeenCalledTimes(2);
    expect(counts.emailsSent).toBe(2);
    expect(sent).toHaveLength(2);
    const row = await withOrg(db, orgId).bulletin.findFirstOrThrow({ where: { id: bulletinId } });
    expect(row.emailStatus).toBe("sent");
  });

  it("stops the run between bulletins once another worker holds the job", async () => {
    await expect(
      weeklyBulletin({ db, log, jobId: "j", payload: {}, heartbeat: lost })
    ).rejects.toThrow(JobLockLostError);
  });
});
