import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb } from "@/lib/db/client";
import { resetEnvCache } from "@/lib/env";

import { getAuth } from "./auth";
import { githubSignInError } from "./github-sign-in";
import { AUTH_LIMITS, signupAllowed } from "./signup-limit";

vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => null,
  sendMail: async () => ({ status: "sent", messageId: "test" }),
}));

const BASE = "https://example.com";
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("GitHub sign-in", () => {
  const key = crypto.randomUUID();
  const emailOf = (tag: string) => `${tag}-${key}@example.com`;
  const db = () => getDb();
  // Better Auth allows an address three sign-ins in ten seconds.
  let attempt = 0;
  let githubUser = { id: 1, login: "ada", name: "Ada", email: "", verified: true };

  beforeAll(() => {
    for (const [name, value] of Object.entries({
      DATABASE_URL: url ?? "",
      BETTER_AUTH_SECRET: "synthetic-test-secret-of-at-least-32-characters",
      BETTER_AUTH_URL: BASE,
      NODE_ENV: "test",
      ALLOW_SIGNUP: "true",
      GITHUB_SIGN_IN: "true",
      GITHUB_APP_CLIENT_ID: "client",
      GITHUB_APP_CLIENT_SECRET: "secret",
    }))
      vi.stubEnv(name, value);
    resetEnvCache();
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      const target = String(input instanceof Request ? input.url : input);
      const { id, login, name, email, verified } = githubUser;
      if (target.includes("/login/oauth/access_token"))
        return Response.json({ access_token: "gho_secret", token_type: "bearer", scope: "" });
      if (target.endsWith("/user/emails"))
        return Response.json([{ email, primary: true, verified }]);
      if (target.endsWith("/user"))
        return Response.json({ id, login, name, email: null, avatar_url: "https://x.test/a" });
      throw new Error(`unexpected request: ${target}`);
    });
  });

  afterAll(async () => {
    const users = await db().user.findMany({
      where: { email: { contains: key } },
      select: { memberships: { select: { orgId: true } } },
    });
    const orgIds = users.flatMap((u) => u.memberships.map((m) => m.orgId));
    await db().org.deleteMany({ where: { id: { in: orgIds } } });
    await db().user.deleteMany({ where: { email: { contains: key } } });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  /** The whole round trip as the browser makes it; where it ends and what it is signed in as. */
  async function signIn(user: Partial<typeof githubUser>, ip = `192.0.2.${++attempt}`) {
    githubUser = { ...githubUser, ...user };
    const start = await getAuth().handler(
      new Request(`${BASE}/api/auth/sign-in/social`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: BASE,
          "x-real-ip": ip,
        },
        body: JSON.stringify({ provider: "github", callbackURL: "/", errorCallbackURL: "/login" }),
      })
    );
    const { url: github } = (await start.json()) as { url: string };
    const state = new URL(github).searchParams.get("state") ?? "";
    const cookie = start.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const back = await getAuth().handler(
      new Request(`${BASE}/api/auth/callback/github?code=c&state=${state}`, {
        headers: { Cookie: cookie, "x-real-ip": ip },
      })
    );
    const signedIn = back.headers.getSetCookie().some((c) => /session_token=[^;]/.test(c));
    return { location: back.headers.get("location") ?? "", signedIn };
  }

  const account = (email: string) =>
    db().user.findUnique({
      where: { email },
      select: { emailVerified: true, accounts: true, memberships: true },
    });

  it("creates a verified account with an organisation and keeps no token", async () => {
    const email = emailOf("new");
    expect(await signIn({ id: 11, email })).toEqual({ location: "/", signedIn: true });
    const user = await account(email);
    expect(user).toMatchObject({ emailVerified: true, memberships: [{ role: "owner" }] });
    expect(user?.accounts).toMatchObject([
      { providerId: "github", accessToken: null, refreshToken: null, idToken: null },
    ]);
    // The second time it is the same account, still without a token.
    expect((await signIn({})).signedIn).toBe(true);
    expect((await account(email))?.accounts).toMatchObject([{ accessToken: null }]);
  });

  it("joins an existing account only when its address was verified", async () => {
    const email = emailOf("taken");
    await getAuth().api.signUpEmail({ body: { name: "First", email, password: "x".repeat(16) } });
    const refused = await signIn({ id: 12, email });
    expect(refused.signedIn).toBe(false);
    expect(refused.location).toContain("/login?error=account_not_linked");
    expect((await account(email))?.accounts).toHaveLength(1);

    await db().user.update({ where: { email }, data: { emailVerified: true } });
    expect((await signIn({ id: 12, email })).signedIn).toBe(true);
    expect((await account(email))?.accounts).toHaveLength(2);
  });

  it("does not join on an address GitHub has not verified", async () => {
    const email = emailOf("claimed");
    await getAuth().api.signUpEmail({ body: { name: "Owner", email, password: "x".repeat(16) } });
    await db().user.update({ where: { email }, data: { emailVerified: true } });
    expect((await signIn({ id: 13, email, verified: false })).signedIn).toBe(false);
    expect((await account(email))?.accounts).toHaveLength(1);
  });

  it("does not open an account on a closed instance, and says so", async () => {
    vi.stubEnv("ALLOW_SIGNUP", "false");
    resetEnvCache();
    try {
      const email = emailOf("closed");
      const refused = await signIn({ id: 14, email, verified: true });
      expect(refused.signedIn).toBe(false);
      const { pathname, searchParams } = new URL(refused.location, BASE);
      expect(pathname).toBe("/login");
      expect(githubSignInError(searchParams.get("error") ?? undefined)).toMatch(/closed/);
      expect(await account(email)).toBeNull();
    } finally {
      vi.stubEnv("ALLOW_SIGNUP", "true");
      resetEnvCache();
    }
  });

  it("counts new accounts per address like email sign-ups, not returning users", async () => {
    const from = "198.51.100.7";
    for (let n = 0; n < AUTH_LIMITS["/sign-up/email"]; n++) expect(signupAllowed(from)).toBe(true);
    const email = emailOf("sixth");
    const refused = await signIn({ id: 15, email }, from);
    expect(refused.signedIn).toBe(false);
    expect(refused.location).toContain("/login?error=signup_limited");
    expect(await account(email)).toBeNull();
    expect((await signIn({ id: 11, email: emailOf("new") }, from)).signedIn).toBe(true);
  });
});
