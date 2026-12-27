import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { claimNextJob, completeJob, enqueueJob, JobLockLostError } from "@/lib/jobs/queue";
import type { JobType } from "@/lib/jobs/types";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";

import { drainQueue, runJob } from "./runner";
import type { JobHandler } from "./types";

const mail = vi.hoisted(() => ({ subjects: [] as string[] }));
vi.mock("@/lib/email/mailer", () => ({
  sendMail: async (message: { subject: string }) => {
    mail.subjects.push(message.subject);
    return { status: "sent", messageId: "m" };
  },
}));

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("runner and job locks against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const key = `runner-${Date.now().toString(36)}`;

  /** The scheduled scan's key; one another test file left due would hold every bulletin here. */
  const FULL_SCAN = "security-scan";

  beforeEach(async () => {
    await db.job.deleteMany({
      where: { OR: [{ dedupeKey: { startsWith: key } }, { dedupeKey: FULL_SCAN }] },
    });
  });

  afterAll(async () => {
    await db.job.deleteMany({
      where: { OR: [{ dedupeKey: { startsWith: key } }, { dedupeKey: FULL_SCAN }] },
    });
    await db.$disconnect();
  });

  async function claimOwn(type: JobType, worker: string) {
    const { id } = await enqueueJob(db, type, {
      dedupeKey: `${key}-${worker}`,
      runAfter: new Date(Date.now() - 1000),
    });
    let job = await claimNextJob(db, worker);
    while (job && job.id !== id) job = await claimNextJob(db, worker);
    if (!job) throw new Error("job not claimed");
    return job;
  }

  /** Simulates a stale-lock release followed by another worker's claim. */
  const takeOver = (id: string) =>
    db.job.update({ where: { id }, data: { lockedBy: "w-other", lockedAt: new Date() } });

  const handlersWith = (handler: JobHandler) =>
    ({ "weekly-bulletin": handler }) as unknown as Record<JobType, JobHandler>;

  it("claims the weekly bulletin only after the security scan due with it", async () => {
    const at = new Date(1000);
    const scan = await enqueueJob(db, "security-scan", {
      dedupeKey: FULL_SCAN,
      runAfter: at,
    });
    // Enqueued a moment earlier by the scheduler.
    const bulletin = await enqueueJob(db, "weekly-bulletin", {
      dedupeKey: `${key}-o-bulletin`,
      runAfter: new Date(0),
    });
    const claimedIds = async () => {
      const ids: string[] = [];
      for (let job = await claimNextJob(db, "w-o", "model"); job;) {
        ids.push(job.id);
        job = await claimNextJob(db, "w-o", "model");
      }
      return ids;
    };
    const setScan = (data: { status: "running" | "pending"; runAfter?: Date }) =>
      db.job.update({ where: { id: scan.id }, data });
    expect(await claimedIds()).not.toContain(bulletin.id);
    await setScan({ status: "running" });
    expect(await claimedIds()).not.toContain(bulletin.id);
    // The scan failed and will be tried again later: the bulletin goes ahead.
    await setScan({ status: "pending", runAfter: new Date(Date.now() + 60_000) });
    expect(await claimedIds()).toContain(bulletin.id);
  });

  it("claims triage only once a running collect has matched its items to every org", async () => {
    const triage = await enqueueJob(db, "triage-items", {
      dedupeKey: `${key}-c-triage`,
      runAfter: new Date(0),
    });
    const collect = await enqueueJob(db, "collect-sources", { dedupeKey: `${key}-c-collect` });
    await db.job.updateMany({
      where: { type: "collect-sources", status: "running" },
      data: { status: "succeeded" },
    });
    const setCollect = (status: "running" | "succeeded") =>
      db.job.update({ where: { id: collect.id }, data: { status, lockedAt: new Date() } });
    const claims = async () => {
      const ids: string[] = [];
      for (let job = await claimNextJob(db, "w-c", "model"); job;) {
        ids.push(job.id);
        job = await claimNextJob(db, "w-c", "model");
      }
      return ids;
    };
    await setCollect("running");
    expect(await claims()).not.toContain(triage.id);
    await setCollect("succeeded");
    expect(await claims()).toContain(triage.id);
  });

  it("runs the other jobs while one waits for the model, and each lane only its own", async () => {
    const due = (type: JobType) =>
      enqueueJob(db, type, { dedupeKey: `${key}-lane-${type}`, runAfter: new Date(0) });
    const [bulletin, scan] = await Promise.all([due("triage-items"), due("security-scan")]);
    // Jobs other test files left due are none of this test's business.
    const ran: string[] = [];
    let answer = () => {};
    const model = new Promise<void>((resolve) => (answer = resolve));
    const all = new Proxy({} as Record<JobType, JobHandler>, {
      get: () => async (ctx: Parameters<JobHandler>[0]) => {
        if (ctx.jobId === bulletin.id) await model;
        ran.push(ctx.jobId);
        return {};
      },
    });
    const stopWhen = (id: string) => () => ran.includes(id);
    const slow = drainQueue(db, all, "w-model", log, stopWhen(bulletin.id), undefined, "model");
    await drainQueue(db, all, "w-main", log, stopWhen(scan.id), undefined, "main");
    expect(ran).toContain(scan.id);
    expect(ran).not.toContain(bulletin.id);
    answer();
    await slow;
    const rows = await db.job.findMany({
      where: { id: { in: [bulletin.id, scan.id] } },
      select: { status: true },
    });
    expect(rows.map((r) => r.status)).toEqual(["succeeded", "succeeded"]);
  });

  it("aborts a handler whose heartbeat finds the lock lost, without touching the job", async () => {
    const job = await claimOwn("weekly-bulletin", "w-lost");
    let afterHeartbeat = false;
    const outcome = await runJob(
      db,
      handlersWith(async (ctx) => {
        await takeOver(job.id);
        await ctx.heartbeat();
        afterHeartbeat = true;
        return {};
      }),
      job,
      log
    );
    expect(outcome).toBe("lost");
    expect(afterHeartbeat).toBe(false);
    const row = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(row).toMatchObject({ status: "running", lockedBy: "w-other", lastError: null });
    const run = await db.run.findFirstOrThrow({ where: { jobId: job.id } });
    expect(run.error).toContain("JobLockLostError");
  });

  it("does not complete a job another worker took over", async () => {
    const job = await claimOwn("weekly-bulletin", "w-late");
    const outcome = await runJob(
      db,
      handlersWith(async () => {
        await takeOver(job.id);
        return {};
      }),
      job,
      log
    );
    expect(outcome).toBe("lost");
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("running");
    expect(await completeJob(db, { id: job.id, lockedBy: "w-other" })).toBe(true);
    expect(new JobLockLostError("x").name).toBe("JobLockLostError");
  });

  it("alerts the operators once a job fails for good, not on a retry", async () => {
    vi.stubEnv("DATABASE_URL", url ?? "");
    vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-test-secret-with-at-least-32-characters");
    vi.stubEnv("BETTER_AUTH_URL", "https://briff.example.com");
    vi.stubEnv("OPS_ALERT_EMAIL", "ops@example.com");
    resetEnvCache();
    mail.subjects = [];
    const slot = { jobType_kind: { jobType: "weekly-bulletin", kind: "failed" as const } };
    await db.opsAlert.deleteMany({ where: slot.jobType_kind });
    const failing = handlersWith(async () => {
      throw new Error("synthesis exploded");
    });
    try {
      const first = await claimOwn("weekly-bulletin", "w-fail");
      await db.job.update({ where: { id: first.id }, data: { maxAttempts: 2 } });
      expect(await runJob(db, failing, { ...first, maxAttempts: 2 }, log)).toBe("retry");
      expect(await db.opsAlert.findUnique({ where: slot })).toBeNull();

      const last = await claimOwn("weekly-bulletin", "w-fail-last");
      await db.job.update({ where: { id: last.id }, data: { maxAttempts: 1 } });
      expect(await runJob(db, failing, { ...last, maxAttempts: 1 }, log)).toBe("failed");
      const row = await db.opsAlert.findUniqueOrThrow({ where: slot });
      expect(row.lastMessage).toBe("Job failed: weekly-bulletin");
      expect(mail.subjects).toEqual(["Briff · Job failed: weekly-bulletin"]);
    } finally {
      await db.opsAlert.deleteMany({ where: slot.jobType_kind });
      vi.unstubAllEnvs();
      resetEnvCache();
    }
  });
});
