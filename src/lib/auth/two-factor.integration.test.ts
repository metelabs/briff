import { createHmac } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb } from "@/lib/db/client";
import { resetEnvCache } from "@/lib/env";

import { getAuth } from "./auth";
import { TWO_FACTOR_ACCOUNT } from "./github-sign-in";

vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => null,
  sendMail: async () => ({ status: "sent", messageId: "test" }),
}));

const BASE = "https://example.com";
const url = process.env.TEST_DATABASE_URL;
const password = "correct-horse-battery";

/** RFC 6238 as an authenticator app computes it, from the base32 key in the QR code. */
function appCode(secret: string, at = Date.now()): string {
  const bits = [...secret.replace(/=+$/, "")]
    .map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

describe.skipIf(!url)("two-factor sign-in", () => {
  const email = `two-factor-${crypto.randomUUID()}@example.com`;
  let ip = 0;
  let userId = "";
  let secret = "";
  let codes: string[] = [];

  function post(path: string, body: unknown, cookie = ""): Promise<Response> {
    return getAuth().handler(
      new Request(`${BASE}/api/auth${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: BASE,
          // Better Auth allows an address 3 of these requests in 10 seconds.
          "x-real-ip": `198.51.100.${++ip}`,
          Cookie: cookie,
        },
        body: JSON.stringify(body),
      })
    );
  }
  const cookieOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .filter((c) => !c.endsWith("="))
      .join("; ");
  const signedInAs = async (cookie: string) =>
    (await getAuth().api.getSession({ headers: new Headers({ Cookie: cookie }) }))?.user.id ?? null;
  const signIn = () => post("/sign-in/email", { email, password });

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url ?? "");
    vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-test-secret-of-at-least-32-characters");
    vi.stubEnv("BETTER_AUTH_URL", BASE);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ALLOW_SIGNUP", "true");
    resetEnvCache();
    await post("/sign-up/email", { name: email, email, password });
    userId = (await getDb().user.findUniqueOrThrow({ where: { email } })).id;
  });

  afterAll(async () => {
    await getDb().org.deleteMany({ where: { name: email } });
    await getDb().user.deleteMany({ where: { email } });
    await getDb().$disconnect();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("is on only after a code was confirmed, and signs other devices out", async () => {
    const other = cookieOf(await signIn());
    const mine = cookieOf(await signIn());
    expect((await post("/two-factor/enable", { password: "wrong-password" }, mine)).status).toBe(
      400
    );
    const setup = (await (await post("/two-factor/enable", { password }, mine)).json()) as {
      totpURI: string;
      backupCodes: string[];
    };
    secret = new URL(setup.totpURI).searchParams.get("secret") ?? "";
    codes = setup.backupCodes;
    // An abandoned setup must not lock anyone out.
    expect(await signedInAs(cookieOf(await signIn()))).toBe(userId);

    const confirmed = await post("/two-factor/verify-totp", { code: appCode(secret) }, mine);
    expect(confirmed.status).toBe(200);
    expect(await signedInAs(cookieOf(confirmed))).toBe(userId);
    expect(await signedInAs(other)).toBeNull();
    // Neither the key nor the codes are stored readable.
    const row = await getDb().twoFactor.findUniqueOrThrow({ where: { userId } });
    expect(row.verified).toBe(true);
    expect(JSON.stringify(row)).not.toContain(codes[0]);
  });

  it("gives no session for the password alone", async () => {
    const [before] = await getDb().session.findMany({ where: { userId }, select: { id: true } });
    const first = await signIn();
    expect(await first.json()).toMatchObject({ twoFactorRedirect: true });
    const pending = cookieOf(first);
    expect(await signedInAs(pending)).toBeNull();

    const wrong = appCode(secret, Date.now() + 86_400_000);
    expect((await post("/two-factor/verify-totp", { code: wrong }, pending)).status).toBe(401);
    const right = await post("/two-factor/verify-totp", { code: appCode(secret) }, pending);
    expect(await signedInAs(cookieOf(right))).toBe(userId);
    // Signing in here leaves the other devices alone.
    expect(await getDb().session.count({ where: { id: before.id } })).toBe(1);
    // The finished sign-in cannot be used again.
    expect((await post("/two-factor/verify-totp", { code: appCode(secret) }, pending)).status).toBe(
      401
    );
  });

  it("takes each recovery code once", async () => {
    const use = async () =>
      post("/two-factor/verify-backup-code", { code: codes[0] }, cookieOf(await signIn()));
    expect(await signedInAs(cookieOf(await use()))).toBe(userId);
    expect((await use()).status).toBe(401);
  });

  it("does not let a new GitHub account join", async () => {
    const { internalAdapter } = await getAuth().$context;
    const link = () =>
      internalAdapter.linkAccount({ userId, providerId: "github", accountId: `gh-${userId}` });
    await expect(link()).rejects.toMatchObject({ body: { code: TWO_FACTOR_ACCOUNT } });
    expect(await getDb().account.count({ where: { userId } })).toBe(1);
  });

  it("is off after the password is given", async () => {
    const pending = cookieOf(await signIn());
    const mine = cookieOf(
      await post("/two-factor/verify-totp", { code: appCode(secret) }, pending)
    );
    expect((await post("/two-factor/disable", { password }, mine)).status).toBe(200);
    expect(await signedInAs(cookieOf(await signIn()))).toBe(userId);
    expect(await getDb().twoFactor.count({ where: { userId } })).toBe(0);
  });
});
