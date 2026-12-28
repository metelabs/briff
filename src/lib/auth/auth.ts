import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";

import { getDb } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { acceptInvite } from "@/lib/members";
import { createOrgForUser } from "@/lib/org";
import { sendPasswordResetEmail, sendVerificationEmailTo } from "./auth-email";
import { endSessionsWithoutCode } from "./two-factor";
import { VERIFIED_CALLBACK, VERIFY_LINK_SECONDS } from "./verify-link";
import { githubSignIn, SIGNUP_CLOSED, SIGNUP_LIMITED, TWO_FACTOR_ACCOUNT } from "./github-sign-in";
import { inviteSignupFor } from "./invite-signup";
import { emailChangeVoided } from "./pending-email-change";
import {
  accountSignInAllowed,
  authAttemptAllowed,
  authRateLimitRules,
  isLimitedAuthPath,
  signupAllowed,
} from "./signup-limit";

/** Where Better Auth sends the browser after an email link; relative to BETTER_AUTH_URL. */
export const RESET_PASSWORD_PATH = "/reset-password";

function createAuth() {
  const env = getEnv();
  const db = getDb();
  const github = githubSignIn(env);

  return betterAuth({
    appName: "Briff",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: prismaAdapter(db, { provider: "postgresql" }),
    rateLimit: {
      enabled: true,
      storage: "memory",
      customRules: authRateLimitRules(),
    },
    advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip"] } },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/verify-email" && (await emailChangeVoided(db, ctx.query?.token))) {
          throw ctx.redirect(`${VERIFIED_CALLBACK}&error=CHANGE_CANCELLED`);
        }
        if (!isLimitedAuthPath(ctx.path)) return;
        const ip = ctx.headers?.get("x-real-ip");
        const body: unknown = ctx.body;
        const email =
          ctx.path === "/sign-in/email" && typeof body === "object" && body && "email" in body
            ? String(body.email)
            : null;
        if (
          !authAttemptAllowed(ctx.path, ip) ||
          (email !== null && !accountSignInAllowed(email, ip))
        ) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message:
              ctx.path === "/sign-up/email"
                ? "Too many sign-up attempts. Try again in one hour."
                : "Too many attempts. Try again in one hour.",
          });
        }
      }),
      after: createAuthMiddleware((ctx) => endSessionsWithoutCode(db, ctx)),
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      autoSignIn: true,
      requireEmailVerification: false,
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      // Not awaited: a send that takes as long as SMTP would tell apart existing accounts.
      sendResetPassword: async ({ user, url }) => {
        void sendPasswordResetEmail(user, url).catch((err: unknown) =>
          log.error({ err, userId: user.id }, "auth: reset email failed")
        );
      },
    },
    ...(github ? { socialProviders: { github } } : {}),
    account: {
      updateAccountOnSignIn: false,
      // A GitHub account joins an existing one only when both sides proved the address: else
      // whoever signed up first with someone's address would share the account with them.
      accountLinking: { enabled: true, trustedProviders: [], requireLocalEmailVerified: true },
    },
    onAPIError: { errorURL: "/login" },
    emailVerification: {
      sendOnSignUp: true,
      // The link proves the address, not who chose the password: whoever opens it signs in with
      // the password (or resets it, which ends every session of someone who signed up first).
      autoSignInAfterVerification: false,
      expiresIn: VERIFY_LINK_SECONDS,
      sendVerificationEmail: async ({ user, url }) => {
        await sendVerificationEmailTo(db, user, url);
      },
    },
    user: { changeEmail: { enabled: true } },
    databaseHooks: {
      account: {
        create: {
          // Signing in needs the GitHub user once; its tokens are never kept.
          before: async (account) => {
            // GitHub sign-in asks for no code here, so whoever controls the mailbox could walk
            // around the second factor with a new GitHub account.
            if (
              account.providerId !== "credential" &&
              (await db.user.count({ where: { id: account.userId, twoFactorEnabled: true } })) > 0
            )
              throw new APIError("FORBIDDEN", {
                code: TWO_FACTOR_ACCOUNT,
                message: "This account is protected by a second factor.",
              });
            return {
              data: { ...account, accessToken: null, refreshToken: null, idToken: null },
            };
          },
        },
      },
      user: {
        create: {
          // The first account can always bootstrap a closed instance, and an invite is
          // always a way in.
          before: async (user, ctx) => {
            if (inviteSignupFor(user.email)) return { data: user };
            if (!getEnv().ALLOW_SIGNUP && (await db.user.count()) > 0) {
              // The GitHub callback redirects with the code; without one it answers with raw JSON.
              throw new APIError("FORBIDDEN", {
                code: SIGNUP_CLOSED,
                message: "Sign-up is disabled.",
              });
            }
            // /sign-up/email was counted in the before-hook; a new GitHub user is known only here.
            if (
              ctx?.path.startsWith("/callback/") &&
              !signupAllowed(ctx.headers?.get("x-real-ip"))
            ) {
              throw new APIError("TOO_MANY_REQUESTS", {
                code: SIGNUP_LIMITED,
                message: "Too many sign-up attempts. Try again in one hour.",
              });
            }
            return { data: user };
          },
          after: async (user) => {
            const invite = inviteSignupFor(user.email);
            if (invite) {
              const joined = await acceptInvite(db, { token: invite.token, userId: user.id });
              if (joined.ok) {
                log.info(
                  { userId: user.id, orgId: joined.orgId },
                  "auth: new user joined by invite"
                );
                return;
              }
              // Revoked or used between the page and the sign-up: the account still needs an org.
              log.warn(
                { userId: user.id, reason: joined.reason },
                "auth: invite sign-up not joined"
              );
            }
            await createOrgForUser(db, { name: user.name || user.email, userId: user.id });
            log.info({ userId: user.id }, "auth: created org for new user");
          },
        },
      },
    },
    // nextCookies stays last: it hands the cookies of the others to Server Actions.
    plugins: [twoFactor({ issuer: "Briff" }), nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;

let instance: Auth | null = null;

// Lazy so `next build` can import route modules without runtime secrets.
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
