import type { ServerEnv } from "@/lib/env";

/** The GitHub App's OAuth client as a sign-in provider, or null when it is off or incomplete. */
export function githubSignIn(
  env: Pick<ServerEnv, "GITHUB_SIGN_IN" | "GITHUB_APP_CLIENT_ID" | "GITHUB_APP_CLIENT_SECRET">
): { clientId: string; clientSecret: string } | null {
  const { GITHUB_APP_CLIENT_ID: clientId, GITHUB_APP_CLIENT_SECRET: clientSecret } = env;
  return env.GITHUB_SIGN_IN && clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** The error code of a sign-up on a closed instance. */
export const SIGNUP_CLOSED = "signup_closed";
/** The error code of a GitHub account that would join one protected by a second factor. */
export const TWO_FACTOR_ACCOUNT = "two_factor_account";
/** The error code of one address opening too many accounts. */
export const SIGNUP_LIMITED = "signup_limited";

const MESSAGES: Record<string, string> = {
  [SIGNUP_CLOSED]:
    "Sign-ups are closed on this instance. To get an account, ask the operator who runs it.",
  [SIGNUP_LIMITED]: "Too many sign-up attempts. Try again in one hour.",
  account_not_linked:
    "An account with this email address already exists. Sign in with your password, verify the address under Settings, then use GitHub.",
  [TWO_FACTOR_ACCOUNT]:
    "This account is protected by an authenticator app, so GitHub cannot be added to it. Sign in with your password and a code. To use GitHub too, turn two-factor sign-in off under Settings, sign in with GitHub once, then turn it on again.",
  email_not_found:
    "GitHub did not share an email address. Add a verified one to your GitHub account, or sign up with your email.",
  access_denied: "GitHub sign-in was cancelled.",
};

/** What /login says for the `error` code the callback came back with; null without one. */
export function githubSignInError(code: string | undefined): string | null {
  if (!code) return null;
  // The code comes from the address bar: `__proto__` must not find anything.
  if (Object.hasOwn(MESSAGES, code)) return MESSAGES[code];
  return "GitHub sign-in did not work. Try again, or use your email.";
}
