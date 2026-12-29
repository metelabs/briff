import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { getDb } from "@/lib/db/client";
import { withOrg } from "@/lib/db/with-org";
import { resetEnvCache } from "@/lib/env";
import { createScanToken, revokeScanToken } from "@/lib/scan/token-store";
import { parsePlan } from "@fix/plan";

import { GET } from "./route";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("GET /api/fixes against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  const suffix = Date.now().toString(36);
  const saved = { ...process.env };
  const userId = `fixes-${suffix}`;
  const pkg = `left-${suffix}`;
  let orgA = "";
  let orgB = "";
  let packageId = "";
  let advisoryId = "";

  const seed = async (
    orgId: string,
    name: string,
    installedVersion: string,
    over: { included?: boolean; source?: "local" | "github" } = {}
  ) => {
    const scoped = withOrg(db, orgId);
    const repo = await scoped.repo.create({
      data: { orgId, name, source: over.source ?? "local", included: over.included ?? true },
    });
    await scoped.dependency.create({
      data: { orgId, repoId: repo.id, packageId, installedVersion, direct: false },
    });
    await scoped.alert.create({ data: { orgId, repoId: repo.id, advisoryId } });
  };

  const token = async (orgId: string, scope: "read" | "upload") =>
    createScanToken(db, orgId, { name: scope, userId, scope });

  const ask = (secret: string | null, repo?: string) =>
    GET(
      new Request(
        `http://127.0.0.1:3000/api/fixes${repo === undefined ? "" : `?repo=${encodeURIComponent(repo)}`}`,
        { headers: secret ? { authorization: `Bearer ${secret}` } : {} }
      )
    );

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: "x".repeat(32),
      BETTER_AUTH_URL: "https://app.example.com",
      NODE_ENV: "test",
    });
    resetEnvCache();
    await db.user.create({ data: { id: userId, name: "Ada", email: `${userId}@example.com` } });
    orgA = (await db.org.create({ data: { name: `fixes-a-${suffix}` } })).id;
    orgB = (await db.org.create({ data: { name: `fixes-b-${suffix}` } })).id;
    await withOrg(db, orgA).orgMember.create({ data: { orgId: orgA, userId, role: "member" } });
    packageId = (await db.package.create({ data: { ecosystem: "npm", name: pkg } })).id;
    advisoryId = (
      await db.advisory.create({
        data: {
          packageId,
          osvId: `GHSA-${suffix}`,
          severity: "HIGH",
          summary: "third-party words",
          affected: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "1.0.5" }] }],
        },
      })
    ).id;
    await seed(orgA, "acme/shop", "1.0.0");
    // The same repo through the GitHub App, scanned later.
    await seed(orgA, "acme/shop", "1.0.2", { source: "github" });
    await seed(orgA, "acme/quiet", "1.0.0", { included: false });
    await seed(orgB, "rival/secret", "1.0.0");
  });

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: { in: [orgA, orgB] } } });
    await db.advisory.deleteMany({ where: { packageId } });
    await db.package.deleteMany({ where: { id: packageId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
    await getDb().$disconnect();
    process.env = saved;
    resetEnvCache();
  });

  it("answers the plan of the token's own repo, without advisory text", async () => {
    const { secret } = await token(orgA, "read");
    const res = await ask(secret, "Acme/Shop");
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain("third-party words");
    const plan = parsePlan(JSON.parse(text));
    expect(plan).toMatchObject({ repo: "acme/shop", watched: true, manual: [], otherPackages: 0 });
    expect(plan.fixes.map((f) => [f.package, f.installed, f.target])).toEqual([
      [pkg, "1.0.0", "1.0.5"],
      [pkg, "1.0.2", "1.0.5"],
    ]);

    expect(parsePlan(await (await ask(secret, "acme/quiet")).json())).toMatchObject({
      watched: false,
      fixes: [],
    });
    expect((await ask(secret, "rival/secret")).status).toBe(404);
    expect((await ask(secret)).status).toBe(400);
  });

  it("needs a read token whose creator is still a member", async () => {
    const read = await token(orgA, "read");
    const upload = await token(orgA, "upload");
    expect((await ask(null, "acme/shop")).status).toBe(401);
    expect((await ask(upload.secret, "acme/shop")).status).toBe(401);
    await revokeScanToken(db, orgA, read.token.id, new Date());
    expect((await ask(read.secret, "acme/shop")).status).toBe(401);
    // Never a member there.
    const foreign = await token(orgB, "read");
    expect((await ask(foreign.secret, "rival/secret")).status).toBe(401);
  });
});
