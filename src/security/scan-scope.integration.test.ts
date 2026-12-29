import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";
import semver from "semver";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";
import type { MailMessage } from "@/lib/email/mailer";
import { ResponseShapeError } from "@/lib/platforms/fetch-with-retry";
import type { OsvHit, OsvQuery, OsvVuln } from "@/sources/osv";

// "Re-check now" queues security-scan with { orgId, manual: true }: only that org's repos are
// queried, alerts OSV no longer reports for the stored version resolve, nothing is re-sent.
const osv = vi.hoisted(() => ({
  vulns: new Map<string, { pkg: string; fixed: string; vuln: unknown }>(),
  queries: [] as OsvQuery[],
  unreadable: new Set<string>(),
  /** Runs while OSV "answers": stands in for an upload racing the scan. */
  during: null as null | (() => Promise<void>),
}));
const sent = vi.hoisted(() => [] as { to: string }[]);
/** Runs after each send: stands in for a slow SMTP pass. */
const mail = vi.hoisted(() => ({
  afterSend: null as null | (() => void),
  failing: new Set<string>(),
  crashing: new Set<string>(),
}));

vi.mock("@/sources/osv", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/sources/osv")>();
  return {
    ...actual,
    queryOsvBatchHits: async (queries: OsvQuery[]): Promise<OsvHit[][]> => {
      osv.queries.push(...queries);
      await osv.during?.();
      return queries.map((q) =>
        [...osv.vulns.entries()]
          .filter(([, v]) => v.pkg === q.name && semver.lt(q.version, v.fixed))
          .map(([id, v]) => ({ id, modified: (v.vuln as OsvVuln).modified }))
      );
    },
    fetchOsvVuln: async (id: string): Promise<OsvVuln> => {
      if (osv.unreadable.has(id)) throw new ResponseShapeError(`osv:vuln:${id}: shape`);
      return actual.osvVulnSchema.parse(osv.vulns.get(id)?.vuln);
    },
  };
});
vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => ({ host: "h", port: 587, user: "u", pass: "p", from: "f@example.com" }),
  sendMail: async (msg: MailMessage) => {
    if (mail.crashing.has(msg.to)) throw new Error("relay bug");
    if (mail.failing.has(msg.to)) return { status: "failed", error: "421 try later" };
    sent.push({ to: msg.to });
    mail.afterSend?.();
    return { status: "sent", messageId: "m" };
  },
}));

const alerted = vi.hoisted(() => [] as { jobType: string; error?: string | null }[]);
vi.mock("@/lib/ops/alerts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ops/alerts")>()),
  sendOpsAlert: async (_db: unknown, alert: { jobType: string; error?: string | null }) => {
    alerted.push({ jobType: alert.jobType, error: alert.error });
    return "sent";
  },
}));

const { securityScan } = await import("./scan");
const { loadJobHealth } = await import("@/lib/ops/health");

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("security-scan scoped to one org", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const suffix = Date.now().toString(36);
  const saved = { ...process.env };
  const pkgName = `scoped-${suffix}`;
  const orgs: { orgId: string; repoId: string; depId: string; email: string }[] = [];
  let packageId = "";

  const run = (payload: object) =>
    securityScan({ db, log, jobId: "j", payload: { ...payload }, heartbeat: async () => {} });
  const alertOf = (orgId: string) =>
    withOrg(db, orgId).alert.findFirstOrThrow({
      select: { resolvedAt: true, resolvedBy: true, deliveredAt: true },
    });

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://app.example.com/",
      NODE_ENV: "test",
    });
    resetEnvCache();
    packageId = (await db.package.create({ data: { ecosystem: "npm", name: pkgName } })).id;
    for (const name of ["a", "b"]) {
      const orgId = (await db.org.create({ data: { name: `scoped-${name}-${suffix}` } })).id;
      const email = `scoped-${name}-${suffix}@example.com`;
      const user = await db.user.create({
        data: { id: `scoped-${name}-${suffix}`, name, email },
      });
      const scoped = withOrg(db, orgId);
      await scoped.orgMember.create({ data: { orgId, userId: user.id } });
      const repo = await scoped.repo.create({
        data: { orgId, name: `repo-${name}-${suffix}`, source: "local", included: true },
      });
      const dep = await scoped.dependency.create({
        data: { orgId, repoId: repo.id, packageId, installedVersion: "1.0.0", direct: true },
      });
      orgs.push({ orgId, repoId: repo.id, depId: dep.id, email });
    }
    const id = `GHSA-scoped-${suffix}`;
    osv.vulns.set(id, {
      pkg: pkgName,
      fixed: "1.0.1",
      vuln: {
        id,
        modified: new Date().toISOString(),
        summary: "scoped",
        database_specific: { severity: "HIGH" },
        affected: [
          {
            package: { ecosystem: "npm", name: pkgName },
            ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "1.0.1" }] }],
          },
        ],
      },
    });
  });

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: { in: orgs.map((o) => o.orgId) } } });
    await db.user.deleteMany({ where: { email: { in: orgs.map((o) => o.email) } } });
    await db.advisory.deleteMany({ where: { packageId } });
    await db.package.deleteMany({ where: { id: packageId } });
    await db.$disconnect();
    process.env = saved;
    resetEnvCache();
  });

  it("queries only the org's repos and resolves what OSV no longer reports", async () => {
    await run({});
    const [a, b] = orgs;
    for (const o of orgs) expect((await alertOf(o.orgId)).resolvedAt).toBeNull();
    const bScannedAt = (await withOrg(db, b.orgId).repo.findFirstOrThrow({})).securityScannedAt;

    // Both repos now store the fixed version (e.g. an upload whose check could not resolve).
    for (const o of orgs) {
      await withOrg(db, o.orgId).dependency.updateMany({
        where: { id: o.depId },
        data: { installedVersion: "1.0.1" },
      });
    }
    osv.queries.length = 0;
    const emailsBefore = sent.length;
    const res = await run({ orgId: a.orgId, manual: true });

    expect(res.counts).toMatchObject({ orgs: 1, manual: 1, alertsResolved: 1 });
    expect(osv.queries.every((q) => q.name !== pkgName || q.version === "1.0.1")).toBe(true);
    expect(await alertOf(a.orgId)).toMatchObject({ resolvedBy: "security_scan" });
    expect((await alertOf(a.orgId)).resolvedAt).not.toBeNull();
    // The other org is left alone: still open, not rescanned.
    expect((await alertOf(b.orgId)).resolvedAt).toBeNull();
    expect((await withOrg(db, b.orgId).repo.findFirstOrThrow({})).securityScannedAt).toEqual(
      bScannedAt
    );
    // Already delivered by the daily run: the re-check sends nothing.
    expect(sent.length).toBe(emailsBefore);
  });

  it("tells the operator about a record it cannot read", async () => {
    const [a] = orgs;
    const id = `EEF-unreadable-${suffix}`;
    const jobType = "security-scan:unreadable";
    osv.vulns.set(id, {
      pkg: pkgName,
      fixed: "9.0.0",
      vuln: { id, modified: new Date().toISOString() },
    });
    osv.unreadable.add(id);
    try {
      const res = await run({ orgId: a.orgId, manual: true });
      expect(res.counts).toMatchObject({ advisoryFetchErrors: 1, alertsNew: 0 });
      expect(alerted).toEqual([{ jobType, error: id }]);
    } finally {
      osv.vulns.delete(id);
      osv.unreadable.clear();
    }
  });

  it("leaves a repo uploaded during the run to the next run", async () => {
    const [, b] = orgs;
    osv.during = async () => {
      await withOrg(db, b.orgId).repo.updateMany({ data: { lastScannedAt: new Date() } });
    };
    try {
      const res = await run({ orgId: b.orgId, manual: true });
      expect(res.counts).toMatchObject({ alertsResolved: 0 });
      expect((await alertOf(b.orgId)).resolvedAt).toBeNull();
    } finally {
      osv.during = null;
    }
    await run({ orgId: b.orgId, manual: true });
    expect(await alertOf(b.orgId)).toMatchObject({ resolvedBy: "security_scan" });
  });

  it("reopens a resolved alert when the stored version is affected again", async () => {
    const [a] = orgs;
    await withOrg(db, a.orgId).dependency.updateMany({
      where: { id: a.depId },
      data: { installedVersion: "1.0.0" },
    });
    await run({ orgId: a.orgId, manual: true });
    expect(await alertOf(a.orgId)).toMatchObject({ resolvedAt: null, resolvedBy: null });
  });

  it("does not count a re-check as the daily run for health", async () => {
    const [a] = orgs;
    // Far in the future, so no other run in the shared test database is newer.
    const finishedAt = new Date(Date.now() + 365 * 86_400_000);
    const job = await db.job.create({
      data: {
        type: "security-scan",
        dedupeKey: `security-scan:org:${a.orgId}`,
        payload: { orgId: a.orgId, manual: true },
        status: "succeeded",
      },
    });
    const run = await db.run.create({
      data: { jobId: job.id, jobType: "security-scan", status: "succeeded", finishedAt },
    });
    try {
      const health = await loadJobHealth(db);
      expect(health.freshness["security-scan"]?.lastSuccessAt).not.toEqual(finishedAt);
    } finally {
      await db.run.delete({ where: { id: run.id } });
      await db.job.delete({ where: { id: job.id } });
    }
  });

  /** An org with two members and an affected repo that no scan has seen. */
  async function orgWithTwoMembers(tag: string) {
    const orgId = (await db.org.create({ data: { name: `scoped-${tag}-${suffix}` } })).id;
    const scoped = withOrg(db, orgId);
    const emails = [`scoped-${tag}1-${suffix}@example.com`, `scoped-${tag}2-${suffix}@example.com`];
    for (const [i, email] of emails.entries()) {
      const user = await db.user.create({
        data: { id: `scoped-${tag}${i}-${suffix}`, name: tag, email },
      });
      await scoped.orgMember.create({ data: { orgId, userId: user.id } });
    }
    const repo = await scoped.repo.create({
      data: { orgId, name: `repo-${tag}-${suffix}`, source: "local", included: true },
    });
    await scoped.dependency.create({
      data: { orgId, repoId: repo.id, packageId, installedVersion: "1.0.0", direct: true },
    });
    const retries = () =>
      db.job.findMany({
        where: { type: "member-mail", payload: { path: ["orgId"], equals: orgId } },
      });
    const cleanup = async () => {
      mail.afterSend = null;
      mail.failing.clear();
      mail.crashing.clear();
      vi.restoreAllMocks();
      await db.job.deleteMany({
        where: { type: "member-mail", payload: { path: ["orgId"], equals: orgId } },
      });
      await db.org.delete({ where: { id: orgId } });
      await db.user.deleteMany({ where: { email: { in: emails } } });
    };
    return { orgId, emails, retries, cleanup };
  }

  it("hands members past the delivery lock's time limit to a retry job", async () => {
    const { orgId, emails, retries, cleanup } = await orgWithTwoMembers("c");
    const realNow = Date.now();
    mail.afterSend = () => {
      vi.spyOn(Date, "now").mockReturnValue(realNow + 9 * 60_000);
    };
    try {
      const before = sent.length;
      await run({ orgId, manual: true });
      expect(sent.slice(before).map((m) => m.to)).toEqual([emails[0]]);
      // Someone received it, so it is not sent again by the next run.
      expect((await alertOf(orgId)).deliveredAt).not.toBeNull();
      expect((await retries()).map((j) => j.payload)).toMatchObject([
        { userId: `scoped-c1-${suffix}` },
      ]);
    } finally {
      await cleanup();
    }
  });

  it("queues only the member whose send failed", async () => {
    const { orgId, emails, retries, cleanup } = await orgWithTwoMembers("d");
    mail.failing.add(emails[1]);
    try {
      const res = await run({ orgId, manual: true });
      expect(res.counts).toMatchObject({ emailsSent: 1, emailsFailed: 1 });
      expect((await alertOf(orgId)).deliveredAt).not.toBeNull();
      expect((await retries()).map((j) => j.payload)).toMatchObject([
        { userId: `scoped-d1-${suffix}`, kind: "security" },
      ]);
    } finally {
      await cleanup();
    }
  });

  it("keeps the alerts and fails the run when nobody could be reached", async () => {
    const { orgId, emails, retries, cleanup } = await orgWithTwoMembers("e");
    for (const email of emails) mail.failing.add(email);
    try {
      await expect(run({ orgId, manual: true })).rejects.toThrow(/no alert email could be sent/);
      expect((await alertOf(orgId)).deliveredAt).toBeNull();
      expect(await retries()).toEqual([]);

      mail.failing.clear();
      expect((await run({ orgId, manual: true })).counts).toMatchObject({ emailsSent: 2 });
      expect((await alertOf(orgId)).deliveredAt).not.toBeNull();
    } finally {
      await cleanup();
    }
  });

  it("alerts the other orgs when one org fails, and still fails the run", async () => {
    // One on each side of the failing org, whatever order the orgs come in.
    const orgsHere = [
      await orgWithTwoMembers("f"),
      await orgWithTwoMembers("g"),
      await orgWithTwoMembers("h"),
    ];
    mail.crashing.add(orgsHere[1].emails[0]);
    try {
      await expect(run({})).rejects.toThrow(/1 of \d+ orgs failed/);
      expect((await alertOf(orgsHere[0].orgId)).deliveredAt).not.toBeNull();
      expect((await alertOf(orgsHere[1].orgId)).deliveredAt).toBeNull();
      expect((await alertOf(orgsHere[2].orgId)).deliveredAt).not.toBeNull();
    } finally {
      for (const o of orgsHere) await o.cleanup();
    }
  });
});
